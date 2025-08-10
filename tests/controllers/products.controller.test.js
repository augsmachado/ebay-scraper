// __tests__/controllers/products.controller.test.js

import ProductsController from "../../controllers/products.controller.js";
import axios from "axios";
import cheerio from "cheerio";
import { validateApiKey } from "../../utils/auth.js";
import pLimit from "p-limit";

jest.mock("axios");
jest.mock("cheerio");
jest.mock("../../utils/auth.js");
jest.mock("p-limit", () => jest.fn(() => (fn) => fn()));

const SERVER = "https://www.ebay.com";
const MINIMUM_OF_LETTERS = 2;
const subdomainsMap = {
	us: "https://www.ebay.com",
	usa: "https://www.ebay.com",
	france: "https://www.ebay.fr",
	germany: "https://www.ebay.de",
};

global.SERVER = SERVER;
global.MINIMUM_OF_LETTERS = MINIMUM_OF_LETTERS;
global.subdomainsMap = subdomainsMap;

describe("ProductsController", () => {
	let req, res;

	beforeEach(() => {
		req = {
			headers: { "x-api-key": "encoded-key" },
			query: {},
			params: {},
		};
		res = {
			json: jest.fn(),
			status: jest.fn().mockReturnThis(),
		};
		jest.clearAllMocks();
	});

	describe("getProducts", () => {
		it("should return products array (happy path)", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => true);
			req.query = { product_name: "laptop", country: "us" };
			const fakeHtml =
				'<li class="s-item s-item__pl-on-bottom"></li><li class="s-item s-item__pl-on-bottom"></li>';
			const $ = jest.fn();
			const products = [
				{
					find: jest.fn((selector) => ({
						text: () =>
							selector === "div.s-item__title" ? "Laptop" : "New",
						attr: () =>
							selector === "a.s-item__link"
								? "https://www.ebay.com/itm/12345"
								: "https://img.ebay.com/1.jpg",
					})),
				},
				{
					find: jest.fn((selector) => ({
						text: () =>
							selector === "div.s-item__title"
								? "Tablet"
								: "Used",
						attr: () =>
							selector === "a.s-item__link"
								? "https://www.ebay.com/itm/67890"
								: "https://img.ebay.com/2.jpg",
					})),
				},
			];
			$.mockReturnValue({
				length: 2,
				each: (cb) => products.forEach((el, i) => cb(i, el)),
				root: () => ({ empty: jest.fn() }),
			});
			cheerio.load.mockReturnValue($);
			axios.mockResolvedValue({ data: fakeHtml });

			// Act
			await ProductsController.getProducts(req, res);

			// Assert
			expect(validateApiKey).toHaveBeenCalledWith("encoded-key");
			expect(res.json).toHaveBeenCalledWith(expect.any(Array));
		});

		it("should return 400 if product_name is not a string", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => true);
			req.query = { product_name: 123 };

			// Act
			await ProductsController.getProducts(req, res);

			// Assert
			expect(res.status).toHaveBeenCalledWith(400);
			expect(res.json).toHaveBeenCalledWith({
				error: "Invalid product name",
				details: "Product name must be a string",
			});
		});

		it("should return 412 if product_name is too short", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => true);
			req.query = { product_name: "a" };

			// Act
			await ProductsController.getProducts(req, res);

			// Assert
			expect(res.status).toHaveBeenCalledWith(412);
			expect(res.json).toHaveBeenCalledWith({
				error: "[412] Precondition failed",
				details: "Provide a product name",
			});
		});

		it("should handle axios error", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => true);
			req.query = { product_name: "laptop" };
			axios.mockRejectedValue(new Error("Network error"));

			// Act
			await ProductsController.getProducts(req, res);

			// Assert
			expect(res.json).toHaveBeenCalledWith({
				error: "Unable to search laptop on server",
				details: expect.anything(),
			});
		});

		it("should handle invalid API key", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => {
				throw new Error("Invalid Ebay Scraper API_KEY");
			});
			req.query = { product_name: "laptop" };

			// Act
			await ProductsController.getProducts(req, res);

			// Assert
			expect(res.status).toHaveBeenCalledWith(412);
			expect(res.json).toHaveBeenCalledWith({
				error: "[412] Precondition failed",
				details: "Invalid Ebay Scraper API_KEY",
			});
		});
	});

	describe("getProductById", () => {
		it("should return product info when found in requested domain (happy path)", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => true);
			req.params = { id: "12345" };
			req.query = { country: "us" };
			const $ = jest.fn();
			const product_info = [
				{ product_id: "12345", product_name: "Laptop" },
			];
			cheerio.load.mockReturnValue($);
			$.mockReturnValue({ length: 1 });
			global.extractProductInfo = jest.fn(() => product_info);
			axios.get.mockResolvedValue({ data: "<div></div>" });

			// Act
			await ProductsController.getProductById(req, res);

			// Assert
			expect(validateApiKey).toHaveBeenCalledWith("encoded-key");
			expect(res.json).toHaveBeenCalledWith(
				expect.arrayContaining([
					expect.objectContaining({
						product_id: "12345",
						product_name: "Laptop",
					}),
					expect.objectContaining({
						requested_domain: "https://www.ebay.com",
						found_in_domain: "https://www.ebay.com",
						found_in_global_store: true,
						found_in_requested_domain: true,
					}),
				])
			);
		});

		it("should return product info when found in another domain", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => true);
			req.params = { id: "12345" };
			req.query = { country: "france" };
			const $ = jest.fn();
			const product_info = [
				{ product_id: "12345", product_name: "Laptop" },
			];
			cheerio.load.mockReturnValue($);
			$.mockReturnValue({ length: 1 });
			global.extractProductInfo = jest.fn(() => product_info);
			axios.get
				.mockRejectedValueOnce(new Error("Not found"))
				.mockResolvedValueOnce({ data: "<div></div>" });

			// Act
			await ProductsController.getProductById(req, res);

			// Assert
			expect(res.json).toHaveBeenCalledWith(
				expect.arrayContaining([
					expect.objectContaining({
						product_id: "12345",
						product_name: "Laptop",
					}),
					expect.objectContaining({
						requested_domain: "https://www.ebay.fr",
						found_in_domain: "https://www.ebay.com",
						found_in_global_store: true,
						found_in_requested_domain: false,
						message: expect.stringContaining(
							"probably no longer available"
						),
					}),
				])
			);
		});

		it("should return 404 if product not found in any domain", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => true);
			req.params = { id: "99999" };
			req.query = { country: "us" };
			const $ = jest.fn();
			cheerio.load.mockReturnValue($);
			$.mockReturnValue({ length: 0 });
			global.extractProductInfo = jest.fn(() => []);
			axios.get.mockRejectedValue(new Error("Not found"));

			// Act
			await ProductsController.getProductById(req, res);

			// Assert
			expect(res.status).toHaveBeenCalledWith(404);
			expect(res.json).toHaveBeenCalledWith(
				expect.objectContaining({
					error: "[404] Not found",
					details: expect.stringContaining(
						"was not found in any supported eBay subdomain"
					),
					lastError: expect.anything(),
				})
			);
		});

		it("should handle invalid API key", async () => {
			// Arrange
			validateApiKey.mockImplementation(() => {
				throw new Error("Invalid Ebay Scraper API_KEY");
			});
			req.params = { id: "12345" };
			req.query = { country: "us" };

			// Act
			await ProductsController.getProductById(req, res);

			// Assert
			expect(res.status).toHaveBeenCalledWith(412);
			expect(res.json).toHaveBeenCalledWith({
				error: "[412] Precondition failed",
				details: "Invalid Ebay Scraper API_KEY",
			});
		});
	});
});
