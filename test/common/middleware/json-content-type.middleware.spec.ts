import { UnsupportedMediaTypeException } from "@nestjs/common";
import express, { NextFunction, Request, Response } from "express";

import { JsonContentTypeMiddleware } from "../../../src/common/middleware/json-content-type.middleware";

function requestWith(headers: Record<string, string>): Request {
	return Object.assign(Object.create(express.request) as Request, {
		headers
	});
}

function run(headers: Record<string, string>) {
	const next = jest.fn() as NextFunction;
	const call = () => {
		new JsonContentTypeMiddleware().use(
			requestWith(headers),
			{} as Response,
			next
		);
	};

	return { call, next };
}

describe("JsonContentTypeMiddleware", () => {
	it.each([
		["application/json", { "content-length": "12" }],
		["application/json; charset=utf-8", { "content-length": "12" }],
		["application/json; charset=UTF-8", { "content-length": "12" }],
		["application/json", { "transfer-encoding": "chunked" }]
	])("lets a %s body through (%p)", (contentType, headers) => {
		const { call, next } = run({ "content-type": contentType, ...headers });

		call();

		expect(next).toHaveBeenCalledTimes(1);
	});

	it.each([
		"text/plain",
		"application/x-www-form-urlencoded",
		"multipart/form-data; boundary=x",
		"application/xml"
	])("rejects a %s body with 415", contentType => {
		const { call, next } = run({
			"content-type": contentType,
			"content-length": "5"
		});

		expect(call).toThrow(UnsupportedMediaTypeException);
		expect(next).not.toHaveBeenCalled();
	});

	it("rejects a body without content type", () => {
		const { call } = run({ "content-length": "5" });

		expect(call).toThrow(UnsupportedMediaTypeException);
	});

	it("rejects a chunked body without content type", () => {
		const { call } = run({ "transfer-encoding": "chunked" });

		expect(call).toThrow(UnsupportedMediaTypeException);
	});

	it("lets a request without body through even with another content type", () => {
		const { call, next } = run({ "content-type": "text/plain" });

		call();

		expect(next).toHaveBeenCalledTimes(1);
	});

	it("lets a request with content-length 0 through", () => {
		const { call, next } = run({
			"content-type": "text/plain",
			"content-length": "0"
		});

		call();

		expect(next).toHaveBeenCalledTimes(1);
	});

	it("lets a request without headers through", () => {
		const { call, next } = run({});

		call();

		expect(next).toHaveBeenCalledTimes(1);
	});
});
