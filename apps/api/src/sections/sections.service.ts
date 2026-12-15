import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import {
	EntityManager,
	FindOptionsOrder,
	QueryDeepPartialEntity,
	Repository
} from "typeorm";

import { sortOrderAfter } from "../common/sorting/sort-order-after";
import { ContactsService } from "../contacts/contacts.service";
import { PeriodsService } from "../periods/periods.service";
import { CreateSectionDto } from "./dto/create-section.dto";
import { UpdateSectionDto } from "./dto/update-section.dto";
import { Section } from "./entities/section.entity";
import { pickFreeCode, toSectionCode } from "./helpers/to-section-code.helper";
import { SectionCode } from "./interfaces/section-code.interface";
import { MAX_SORT_ORDER } from "./sections.constants";
import {
	InvalidShareError,
	SectionCodeAlreadyInUseError,
	SectionNotEmptyError,
	SectionNotFoundError
} from "./sections.errors";
import type { ShareType } from "./types/share-type.type";

const DEFAULT_SHARE_TYPE: ShareType = "percent";
const DEFAULT_SHARE_VALUE = 100;
const MAX_PERCENT = 100;
const MAX_CODE_ATTEMPTS = 5;
const SECTION_ORDER: FindOptionsOrder<Section> = {
	sortOrder: "ASC",
	createdAt: "ASC",
	id: "ASC"
};

@Injectable()
export class SectionsService {
	constructor(
		@InjectRepository(Section)
		private readonly sectionsRepository: Repository<Section>,
		private readonly periodsService: PeriodsService,
		private readonly contactsService: ContactsService
	) {}

	async findAllByPeriod(
		periodId: string,
		manager: EntityManager = this.sectionsRepository.manager
	): Promise<Section[]> {
		return await manager.find(Section, {
			where: { periodId },
			order: SECTION_ORDER
		});
	}

	async findOne(periodId: string, id: string): Promise<Section> {
		const section = await this.sectionsRepository.findOne({
			where: { id, periodId }
		});
		if (!section) throw new SectionNotFoundError(id);

		return section;
	}

	async create(
		userId: string,
		year: number,
		month: number,
		createSectionDto: CreateSectionDto
	): Promise<Section> {
		this.assertValidShare(
			createSectionDto.shareType ?? DEFAULT_SHARE_TYPE,
			createSectionDto.shareValue ?? DEFAULT_SHARE_VALUE
		);

		return await this.sectionsRepository.manager.transaction(
			async manager => {
				if (createSectionDto.defaultContactId)
					await this.contactsService.lockAssignable(
						manager,
						userId,
						createSectionDto.defaultContactId
					);
				const period = await this.periodsService.findOneForShare(
					userId,
					year,
					month,
					manager
				);
				return await this.insertWithFreeCode(
					manager,
					userId,
					period.id,
					createSectionDto
				);
			}
		);
	}

	async update(
		userId: string,
		periodId: string,
		id: string,
		updateSectionDto: UpdateSectionDto
	): Promise<Section> {
		const section = await this.findOne(periodId, id);
		const { defaultContactId } = updateSectionDto;
		const assignsContact =
			!!defaultContactId && defaultContactId !== section.defaultContactId;
		this.sectionsRepository.merge(section, updateSectionDto);
		this.assertValidShare(section.shareType, section.shareValue);

		if (!assignsContact) return await this.sectionsRepository.save(section);

		return await this.sectionsRepository.manager.transaction(
			async manager => {
				await this.contactsService.lockAssignable(
					manager,
					userId,
					defaultContactId
				);

				return await manager.save(section);
			}
		);
	}

	async remove(periodId: string, id: string): Promise<void> {
		await this.sectionsRepository.manager.transaction(async manager => {
			const section = await manager.findOne(Section, {
				where: { id, periodId },
				lock: { mode: "pessimistic_write" }
			});
			if (!section) throw new SectionNotFoundError(id);

			const hasRows = await manager.exists("Transaction", {
				where: { sectionId: id }
			});
			if (hasRows) throw new SectionNotEmptyError(id);

			await manager.remove(section);
		});
	}

	async copyToPeriod(
		userId: string,
		fromPeriodId: string,
		toPeriodId: string,
		manager: EntityManager
	): Promise<void> {
		const repository = manager.getRepository(Section);
		const sections = await repository.find({
			where: { periodId: fromPeriodId },
			order: SECTION_ORDER
		});
		const activeContacts = await this.contactsService.findActiveForShare(
			manager,
			userId,
			sections.flatMap(({ defaultContactId }) => defaultContactId ?? [])
		);
		const activeContactIds = new Set(activeContacts.map(({ id }) => id));
		const copies = sections.map((section, sortOrder) =>
			repository.create({
				periodId: toPeriodId,
				code: section.code,
				name: section.name,
				description: section.description,
				type: section.type,
				sortOrder,
				countsInTotal: section.countsInTotal,
				recurringByDefault: section.recurringByDefault,
				shareType: section.shareType,
				shareValue: section.shareValue,
				defaultContactId:
					section.defaultContactId !== null &&
					activeContactIds.has(section.defaultContactId)
						? section.defaultContactId
						: null
			})
		);

		await repository.save(copies);
	}

	async findCodes(userId: string): Promise<SectionCode[]> {
		const sections = await this.sectionsRepository
			.createQueryBuilder("section")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("period.userId = :userId", { userId })
			.orderBy("section.code", "ASC")
			.addOrderBy("period.year", "DESC")
			.addOrderBy("period.month", "DESC")
			.getMany();

		const latestNameByCode = new Map<string, string>();
		for (const { code, name } of sections)
			if (!latestNameByCode.has(code)) latestNameByCode.set(code, name);

		return [...latestNameByCode].map(([code, name]) => ({ code, name }));
	}

	private async insertWithFreeCode(
		manager: EntityManager,
		userId: string,
		periodId: string,
		createSectionDto: CreateSectionDto
	): Promise<Section> {
		const { connect: _connect, ...fields } = createSectionDto;
		const sortOrder =
			fields.sortOrder ??
			(await this.findNextSortOrder(manager, periodId));

		for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt++) {
			const code = await this.resolveCode(
				manager,
				userId,
				periodId,
				createSectionDto
			);
			const section = manager.create(Section, {
				...fields,
				description: fields.description ?? null,
				defaultContactId: fields.defaultContactId ?? null,
				sortOrder,
				code,
				periodId
			});
			if (await this.insertUnlessDuplicated(manager, section))
				return section;
			if (createSectionDto.code) break;
		}

		throw new SectionCodeAlreadyInUseError(
			createSectionDto.code ?? toSectionCode(createSectionDto.name)
		);
	}

	private async findNextSortOrder(
		manager: EntityManager,
		periodId: string
	): Promise<number> {
		const last = await manager.maximum(Section, "sortOrder", { periodId });

		return sortOrderAfter(last, MAX_SORT_ORDER);
	}

	private async insertUnlessDuplicated(
		manager: EntityManager,
		section: Section
	): Promise<boolean> {
		const result = await manager
			.createQueryBuilder()
			.insert()
			.into(Section)
			.values(section as QueryDeepPartialEntity<Section>)
			.orIgnore()
			.execute();

		return (result.raw as unknown[]).length > 0;
	}

	private async resolveCode(
		manager: EntityManager,
		userId: string,
		periodId: string,
		createSectionDto: CreateSectionDto
	): Promise<string> {
		if (createSectionDto.code) {
			const taken = await this.findPeriodCodes(manager, periodId);
			if (taken.has(createSectionDto.code))
				throw new SectionCodeAlreadyInUseError(createSectionDto.code);

			return createSectionDto.code;
		}

		const taken =
			createSectionDto.connect === false
				? await this.findUserCodes(manager, userId)
				: await this.findPeriodCodes(manager, periodId);

		return pickFreeCode(toSectionCode(createSectionDto.name), taken);
	}

	private async findPeriodCodes(
		manager: EntityManager,
		periodId: string
	): Promise<Set<string>> {
		const sections = await manager.find(Section, {
			where: { periodId },
			select: { code: true }
		});

		return new Set(sections.map(section => section.code));
	}

	private async findUserCodes(
		manager: EntityManager,
		userId: string
	): Promise<Set<string>> {
		const sections = await manager
			.createQueryBuilder(Section, "section")
			.select("section.code")
			.innerJoin("Period", "period", "period.id = section.periodId")
			.where("period.userId = :userId", { userId })
			.getMany();

		return new Set(sections.map(section => section.code));
	}

	private assertValidShare(shareType: ShareType, shareValue: number): void {
		const isValid =
			shareType === "percent"
				? shareValue >= 0 && shareValue <= MAX_PERCENT
				: shareValue >= 0;
		if (!isValid) throw new InvalidShareError(shareType, shareValue);
	}
}
