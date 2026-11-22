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
	Post,
	Query
} from "@nestjs/common";

import { Auth } from "../auth/decorators/auth.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import type { AuthUser } from "../auth/interfaces/auth-user.interface";
import { Serialize } from "../common/decorators/serialize.decorator";
import { PeriodsService } from "../periods/periods.service";
import { CreateTransactionDto } from "./dto/create-transaction.dto";
import { SeriesScopeDto } from "./dto/series-scope.dto";
import { UpdateTransactionDto } from "./dto/update-transaction.dto";
import type { PropagatedTransaction } from "./interfaces/propagated-transaction.interface";
import type { TransactionWithSeries } from "./interfaces/transaction-with-series.interface";
import { PropagatedTransactionResponse } from "./responses/propagated-transaction.response";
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
	): Promise<TransactionWithSeries[]> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionsService.findAllByPeriod(period.id);
	}

	@Auth("transactions:create")
	@Serialize(PropagatedTransactionResponse)
	@Post()
	async create(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Body() createTransactionDto: CreateTransactionDto,
		@Query() { scope }: SeriesScopeDto
	): Promise<PropagatedTransaction> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionsService.create(
			period,
			createTransactionDto,
			scope
		);
	}

	@Auth("transactions:update")
	@Serialize(PropagatedTransactionResponse)
	@Patch(":id")
	async update(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() updateTransactionDto: UpdateTransactionDto,
		@Query() { scope }: SeriesScopeDto
	): Promise<PropagatedTransaction> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionsService.update(
			period,
			id,
			updateTransactionDto,
			scope
		);
	}

	@Auth("transactions:delete")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Delete(":id")
	async remove(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Query() { scope }: SeriesScopeDto
	): Promise<void> {
		const period = await this.periodsService.findOne(user.id, year, month);
		await this.transactionsService.remove(period, id, scope);
	}
}
