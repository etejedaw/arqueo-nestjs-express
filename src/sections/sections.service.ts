import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";

import { CreateSectionDto } from "./dto/create-section.dto";
import { UpdateSectionDto } from "./dto/update-section.dto";
import { Section } from "./entities/section.entity";
import { pickFreeCode, toSectionCode } from "./helpers/to-section-code.helper";
import { SectionCode } from "./interfaces/section-code.interface";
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

@Injectable()
export class SectionsService {
	constructor(
		@InjectRepository(Section)
		private readonly sectionsRepository: Repository<Section>
	) {}

	async findAllByPeriod(periodId: string): Promise<Section[]> {
		return await this.sectionsRepository.find({
			where: { periodId },
			order: { sortOrder: "ASC", createdAt: "ASC" }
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
		periodId: string,
		createSectionDto: CreateSectionDto
	): Promise<Section> {
		this.assertValidShare(
			createSectionDto.shareType ?? DEFAULT_SHARE_TYPE,
			createSectionDto.shareValue ?? DEFAULT_SHARE_VALUE
		);
		const code = await this.resolveCode(userId, periodId, createSectionDto);

		const { connect: _connect, ...fields } = createSectionDto;
		const section = this.sectionsRepository.create({
			...fields,
			description: fields.description ?? null,
			code,
			periodId
		});

		return await this.sectionsRepository.save(section);
	}

	async update(
		periodId: string,
		id: string,
		updateSectionDto: UpdateSectionDto
	): Promise<Section> {
		const section = await this.findOne(periodId, id);
		this.sectionsRepository.merge(section, updateSectionDto);
		this.assertValidShare(section.shareType, section.shareValue);

		return await this.sectionsRepository.save(section);
	}

	async remove(periodId: string, id: string): Promise<void> {
		const section = await this.findOne(periodId, id);
		const hasRows = await this.sectionsRepository.manager.exists(
			"Transaction",
			{ where: { sectionId: id } }
		);
		if (hasRows) throw new SectionNotEmptyError(id);

		await this.sectionsRepository.remove(section);
	}

	async copyToPeriod(
		fromPeriodId: string,
		toPeriodId: string,
		manager?: EntityManager
	): Promise<void> {
		const repository = manager
			? manager.getRepository(Section)
			: this.sectionsRepository;
		const sections = await repository.find({
			where: { periodId: fromPeriodId },
			order: { sortOrder: "ASC", createdAt: "ASC" }
		});
		const copies = sections.map(section =>
			repository.create({
				periodId: toPeriodId,
				code: section.code,
				name: section.name,
				description: section.description,
				type: section.type,
				sortOrder: section.sortOrder,
				countsInTotal: section.countsInTotal,
				shareType: section.shareType,
				shareValue: section.shareValue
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

	private async resolveCode(
		userId: string,
		periodId: string,
		createSectionDto: CreateSectionDto
	): Promise<string> {
		if (createSectionDto.code) {
			const taken = await this.findPeriodCodes(periodId);
			if (taken.has(createSectionDto.code))
				throw new SectionCodeAlreadyInUseError(createSectionDto.code);

			return createSectionDto.code;
		}

		const taken =
			createSectionDto.connect === false
				? await this.findUserCodes(userId)
				: await this.findPeriodCodes(periodId);

		return pickFreeCode(toSectionCode(createSectionDto.name), taken);
	}

	private async findPeriodCodes(periodId: string): Promise<Set<string>> {
		const sections = await this.sectionsRepository.find({
			where: { periodId },
			select: { code: true }
		});

		return new Set(sections.map(section => section.code));
	}

	private async findUserCodes(userId: string): Promise<Set<string>> {
		const sections = await this.sectionsRepository
			.createQueryBuilder("section")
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
