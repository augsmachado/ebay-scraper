// __tests__/index.verifyCache.test.js

import { jest } from "@jest/globals";

// Import the function directly or via require if needed
import { verifyCache } from "../index.js";

describe("verifyCache middleware", () => {
	let req, res, next, cache;

	beforeEach(() => {
		// Arrange
		req = { params: { id: "abc123" } };
		res = {
			status: jest.fn().mockReturnThis(),
			json: jest.fn(),
		};
		next = jest.fn();

		// Mock global cache
		cache = {
			has: jest.fn(),
			get: jest.fn(),
		};
		global.cache = cache;
	});

	it("should return cached value if present (happy path)", () => {
		// Arrange
		cache.has.mockReturnValue(true);
		cache.get.mockReturnValue({ foo: "bar" });

		// Act
		verifyCache(req, res, next);

		// Assert
		expect(cache.has).toHaveBeenCalledWith("abc123");
		expect(cache.get).toHaveBeenCalledWith("abc123");
		expect(res.status).toHaveBeenCalledWith(200);
		expect(res.json).toHaveBeenCalledWith({ foo: "bar" });
		expect(next).not.toHaveBeenCalled();
	});

	it("should call next if cache does not have the id (happy path)", () => {
		// Arrange
		cache.has.mockReturnValue(false);

		// Act
		verifyCache(req, res, next);

		// Assert
		expect(cache.has).toHaveBeenCalledWith("abc123");
		expect(next).toHaveBeenCalled();
		expect(res.status).not.toHaveBeenCalled();
		expect(res.json).not.toHaveBeenCalled();
	});

	it("should call next if id is undefined (edge case)", () => {
		// Arrange
		req.params = {};
		cache.has.mockReturnValue(false);

		// Act
		verifyCache(req, res, next);

		// Assert
		expect(cache.has).toHaveBeenCalledWith(undefined);
		expect(next).toHaveBeenCalled();
		expect(res.status).not.toHaveBeenCalled();
		expect(res.json).not.toHaveBeenCalled();
	});

	it("should throw error if cache.has throws (error case)", () => {
		// Arrange
		cache.has.mockImplementation(() => {
			throw new Error("Cache error");
		});

		// Act & Assert
		expect(() => verifyCache(req, res, next)).toThrow("Error: Cache error");
	});

	it("should throw error if cache.get throws (error case)", () => {
		// Arrange
		cache.has.mockReturnValue(true);
		cache.get.mockImplementation(() => {
			throw new Error("Get error");
		});

		// Act & Assert
		expect(() => verifyCache(req, res, next)).toThrow("Error: Get error");
	});
});
