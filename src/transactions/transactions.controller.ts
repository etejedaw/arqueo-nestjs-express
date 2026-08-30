import {
	Body,
	Controller,
	Delete,
	Get,
	HttpCode,
	HttpStatus,
	Param,
	ParseIntPipe,
	ParseUUIDPipe,
	Patch,
	Post
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { PeriodsService } from "../periods/periods.service";
import { CreateTransactionDto } from "./dto/create-transaction.dto";
import { UpdateTransactionDto } from "./dto/update-transaction.dto";
import type { TransactionWithShare } from "./interfaces/transaction-with-share.interface";
import { TransactionResponse } from "./responses/transaction.response";
import { TransactionsService } from "./transactions.service";

@Controller("periods/:year/:month/transactions")
export class TransactionsController {
	constructor(
		private readonly transactionsService: TransactionsService,
		private readonly periodsService: PeriodsService
	) {}

	@Auth("transactions:read")
	@Serialize(TransactionResponse)
	@Get()
	async findAll(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number
	): Promise<TransactionWithShare[]> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionsService.findAllByPeriod(period.id);
	}

	@Auth("transactions:create")
	@Serialize(TransactionResponse)
	@Post()
	async create(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Body() createTransactionDto: CreateTransactionDto
	): Promise<TransactionWithShare> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionsService.create(
			period.id,
			createTransactionDto
		);
	}

	@Auth("transactions:update")
	@Serialize(TransactionResponse)
	@Patch(":id")
	async update(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() updateTransactionDto: UpdateTransactionDto
	): Promise<TransactionWithShare> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionsService.update(
			period.id,
			id,
			updateTransactionDto
		);
	}

	@Auth("transactions:delete")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Delete(":id")
	async remove(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string
	): Promise<void> {
		const period = await this.periodsService.findOne(user.id, year, month);
		await this.transactionsService.remove(period.id, id);
	}
}
