import {
	Body,
	Controller,
	Delete,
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
import { CreateTransactionItemDto } from "./dto/create-transaction-item.dto";
import { UpdateTransactionItemDto } from "./dto/update-transaction-item.dto";
import type { TransactionWithSeries } from "./interfaces/transaction-with-series.interface";
import { TransactionResponse } from "./responses/transaction.response";
import { TransactionItemsService } from "./transaction-items.service";

@Controller("periods/:year/:month/transactions/:id/items")
export class TransactionItemsController {
	constructor(
		private readonly transactionItemsService: TransactionItemsService,
		private readonly periodsService: PeriodsService
	) {}

	@Auth("transactions:update")
	@Serialize(TransactionResponse)
	@Post()
	async create(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Body() createTransactionItemDto: CreateTransactionItemDto
	): Promise<TransactionWithSeries> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionItemsService.create(
			period.id,
			id,
			createTransactionItemDto
		);
	}

	@Auth("transactions:update")
	@Serialize(TransactionResponse)
	@Patch(":itemId")
	async update(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Param("itemId", ParseUUIDPipe) itemId: string,
		@Body() updateTransactionItemDto: UpdateTransactionItemDto
	): Promise<TransactionWithSeries> {
		const period = await this.periodsService.findOne(user.id, year, month);
		return await this.transactionItemsService.update(
			period.id,
			id,
			itemId,
			updateTransactionItemDto
		);
	}

	@Auth("transactions:update")
	@HttpCode(HttpStatus.NO_CONTENT)
	@Delete(":itemId")
	async remove(
		@CurrentUser() user: AuthUser,
		@Param("year", ParseIntPipe) year: number,
		@Param("month", ParseIntPipe) month: number,
		@Param("id", ParseUUIDPipe) id: string,
		@Param("itemId", ParseUUIDPipe) itemId: string
	): Promise<void> {
		const period = await this.periodsService.findOne(user.id, year, month);
		await this.transactionItemsService.remove(period.id, id, itemId);
	}
}
