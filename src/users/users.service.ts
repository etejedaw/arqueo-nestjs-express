import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { EntityManager, Repository } from "typeorm";

import { HashingService } from "../common/hashing/hashing.service";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { CreateUserDto } from "./dto/create-user.dto";
import { UpdateUserDto } from "./dto/update-user.dto";
import { User } from "./entities/user.entity";
import { UserScope } from "./types/user-scope.type";
import {
	EmailAlreadyInUseError,
	LastAdminError,
	UserNotFoundError
} from "./users.errors";

@Injectable()
export class UsersService {
	private readonly writeLock = { mode: "pessimistic_write" } as const;

	constructor(
		@InjectRepository(User)
		private readonly usersRepository: Repository<User>,
		private readonly hashingService: HashingService
	) {}

	async create(createUserDto: CreateUserDto): Promise<User> {
		const existing = await this.usersRepository.findOne({
			where: { email: createUserDto.email },
			withDeleted: true
		});
		if (existing) throw new EmailAlreadyInUseError(createUserDto.email);

		const user = this.usersRepository.create(createUserDto);
		const inserted = await this.insertUnlessDuplicated(user);
		if (!inserted) throw new EmailAlreadyInUseError(createUserDto.email);

		return user;
	}

	async findAll(scope: UserScope): Promise<User[]> {
		return await this.usersRepository.find({
			withDeleted: scope === "all"
		});
	}

	async findById(id: string, scope: UserScope): Promise<User> {
		const user = await this.usersRepository.findOne({
			where: { id },
			withDeleted: scope === "all"
		});
		if (!user) throw new UserNotFoundError(id);

		return user;
	}

	async hasActiveAdmin(): Promise<boolean> {
		return await this.usersRepository.existsBy({ isAdmin: true });
	}

	async findByEmail(email: string): Promise<User | null> {
		return await this.usersRepository.findOneBy({ email });
	}

	async update(id: string, updateUserDto: UpdateUserDto): Promise<User> {
		return await this.usersRepository.manager.transaction(async manager => {
			const activeAdmins = await this.lockActiveAdmins(manager);
			const user = await this.lockUser(manager, id, "active");
			if (updateUserDto.email && updateUserDto.email !== user.email) {
				const existing = await manager.findOne(User, {
					where: { email: updateUserDto.email },
					withDeleted: true
				});
				if (existing)
					throw new EmailAlreadyInUseError(updateUserDto.email);
			}
			if (updateUserDto.isAdmin === false)
				this.assertAnotherAdminRemains(activeAdmins, user);

			manager.merge(User, user, updateUserDto);
			await manager.save(user);

			return await this.lockUser(manager, id, "active");
		});
	}

	async updatePassword(id: string, password: string): Promise<void> {
		await this.findById(id, "active");
		await this.usersRepository.update(id, {
			password,
			passwordChangedAt: () => "CURRENT_TIMESTAMP"
		});
	}

	async changePassword(
		id: string,
		changePasswordDto: ChangePasswordDto
	): Promise<void> {
		const password = await this.hashingService.hash(
			changePasswordDto.password
		);
		await this.updatePassword(id, password);
	}

	async remove(id: string): Promise<boolean> {
		return await this.usersRepository.manager.transaction(async manager => {
			const activeAdmins = await this.lockActiveAdmins(manager);
			const user = await this.lockUser(manager, id, "all");
			if (user.deletedAt) return false;

			this.assertAnotherAdminRemains(activeAdmins, user);
			await manager.softDelete(User, id);

			return true;
		});
	}

	async reactivate(id: string): Promise<void> {
		const user = await this.usersRepository.findOne({
			where: { id },
			withDeleted: true
		});
		if (!user) throw new UserNotFoundError(id);
		if (!user.deletedAt) return;

		await this.usersRepository.restore(id);
	}

	async delete(id: string): Promise<boolean> {
		return await this.usersRepository.manager.transaction(async manager => {
			const activeAdmins = await this.lockActiveAdmins(manager);
			const user = await this.lockUser(manager, id, "all");

			this.assertAnotherAdminRemains(activeAdmins, user);
			const result = await manager.delete(User, id);

			return (result.affected ?? 0) > 0;
		});
	}

	private async lockActiveAdmins(manager: EntityManager): Promise<User[]> {
		return await manager.find(User, {
			where: { isAdmin: true },
			order: { id: "ASC" },
			lock: this.writeLock
		});
	}

	private async lockUser(
		manager: EntityManager,
		id: string,
		scope: UserScope
	): Promise<User> {
		const user = await manager.findOne(User, {
			where: { id },
			withDeleted: scope === "all",
			lock: this.writeLock
		});
		if (!user) throw new UserNotFoundError(id);

		return user;
	}

	private assertAnotherAdminRemains(activeAdmins: User[], user: User): void {
		const isActiveAdmin = activeAdmins.some(admin => admin.id === user.id);
		if (isActiveAdmin && activeAdmins.length === 1)
			throw new LastAdminError(user.id);
	}

	private async insertUnlessDuplicated(user: User): Promise<boolean> {
		const result = await this.usersRepository
			.createQueryBuilder()
			.insert()
			.values(user)
			.orIgnore()
			.execute();

		return (result.raw as unknown[]).length > 0;
	}
}
