import axios from "axios";
import axiosRetry from "axios-retry";
import * as cheerio from "cheerio";
import dotenv from "dotenv";
import pLimit from "p-limit";

// Configure automatic retry for Axios:
// - 3 attempts
// - Retry on network errors, timeout, 5xx and 429
// - Exponential backoff
axiosRetry(axios, {
	retries: 3,
	retryDelay: axiosRetry.exponentialDelay,
	retryCondition: (error) => {
		// Retry on network errors, timeout, 5xx and 429
		return (
			axiosRetry.isNetworkOrIdempotentRequestError(error) ||
			(error.response &&
				(error.response.status >= 500 || error.response.status === 429))
		);
	},
	onRetry: (retryCount, error, requestConfig) => {
		const url = requestConfig?.url || requestConfig;
		const status = error?.response?.status || "NO_STATUS";
		console.warn(
			`[axios-retry] Retry #${retryCount} for ${url} (status: ${status}) - error: ${error.message}`
		);
	},
});

// Define .env config
dotenv.config();
const SERVER = process.env.SERVER_BASE_URL;
const { API_KEY } = process.env;
const MINIMUM_OF_LETTERS = 2;

// Limit the number of concurrent requests to avoid overwhelming the server
const CONCURRENCY_LIMIT = 20;
const limit = pLimit(CONCURRENCY_LIMIT);

// Define ebay subdomains
const subdomainsMap = {
	us: "https://www.ebay.com",
	usa: "https://www.ebay.com",
	australia: "https://www.ebay.com.au",
	austria: "https://www.ebay.at",
	canada: "https://www.ebay.ca",
	france: "https://www.ebay.fr",
	germany: "https://www.ebay.de",
	"hong kong": "https://www.ebay.com.hk",
	ireland: "https://www.ebay.ie",
	italy: "https://www.ebay.it",
	malaysia: "https://www.ebay.com.my",
	netherlands: "https://www.ebay.nl",
	philippines: "https://www.ebay.ph",
	poland: "https://www.ebay.pl",
	singapore: "https://www.ebay.com.sg",
	spain: "https://www.ebay.es",
	switzerland: "https://www.ebay.ch",
	"united kingdom": "https://www.ebay.co.uk",
};

function extractProductList($, product_name) {
	const products = $("li.s-item.s-item__pl-on-bottom");
	let ebay_products = [];

	products.each((index, element) => {
		const products_name = $(element)
			.find("div.s-item__title")
			.text()
			.trim();

		const condition = $(element)
			.find("div.s-item__subtitle > span.SECONDARY_INFO")
			.text()
			.trim();

		const price = $(element).find("span.s-item__price").text().trim();

		const discount = $(element)
			.find("span.s-item__discount.s-item__discount > span.BOLD")
			.text()
			.trim();

		const location_global = $(element)
			.find("span.s-item__location.s-item__itemLocation")
			.text()
			.trim();

		const location_local = $(element)
			.find("span.s-item__location.s-item__itemLocation > span.ITALIC")
			.text()
			.trim();

		const logistics_cost = $(element)
			.find("span.s-item__shipping.s-item__logisticsCost")
			.text()
			.trim();

		const description = $(element)
			.find("div.s-item__subtitle")
			.text()
			.trim();

		const sales_potential = $(element)
			.find(
				"div.s-item__detail.s-item__detail--primary > span.s-item__hotness.s-item__itemHotness > span.BOLD"
			)
			.text()
			.trim();

		const url = $(element).find("a.s-item__link").attr("href");

		const thumbnail = $(element)
			.find("div.s-item__image-wrapper > img")
			.attr("src");

		const reviews = $(element).find("div.s-item__reviews > a").attr("href");

		const sub = url ? url.split("/") : [];
		const id =
			sub.length > 0 && sub.indexOf("itm") !== -1
				? sub[sub.indexOf("itm") + 1].substring(
						0,
						sub[sub.indexOf("itm") + 1].indexOf("?")
				  )
				: undefined;

		ebay_products.push({
			product_id: id,
			name:
				products_name.length > 0
					? products_name.toUpperCase()
					: product_name.toUpperCase(),
			condition: condition.toUpperCase(),
			price: price.toUpperCase(),
			discount:
				discount.length > 0 ? discount.toUpperCase() : "uninformed",
			product_location:
				location_global.length > 0
					? location_global.toUpperCase()
					: location_local.length > 0
					? location_local.toUpperCase()
					: "uninformed",
			logistics_cost: logistics_cost.toUpperCase(),
			description: description.toUpperCase(),
			sales_potential:
				sales_potential.length > 0 ? sales_potential : "uninformed",
			link: url,
			reviews: reviews,
			thumbnail: thumbnail,
		});
	});

	ebay_products.shift();
	ebay_products.shift();

	// Free up Cheerio memory
	$.root().empty();

	return ebay_products;
}

function extractProductInfo($, id, link) {
	const product = $("div.main-container");
	const seller = $("div#STORE_INFORMATION");
	const images = $("div.ux-image-grid.no-scrollbar");

	// Get seller and product reviews
	let seller_infos = [];
	seller.each((index, element) => {
		const logotype = $(element)
			.find("img.x-store-information__logo")
			.attr("src");

		const seller_name = $(element)
			.find("div.x-store-information__store-name-wrapper > h2")
			.attr("title");

		const positive_feedback = $(element)
			.find(
				"div.x-store-information__store-name-wrapper > h4.x-store-information__highlights > span.ux-textspans"
			)
			.text()
			.trim()
			.split("%");

		const sold_items = $(element)
			.find(
				"div.x-store-information__store-name-wrapper > h4.x-store-information__highlights > span.ux-textspans.ux-textspans--SECONDARY"
			)
			.text()
			.trim();

		const contact = $(element)
			.find(
				"div.x-store-information__cta-container > a.ux-call-to-action.fake-btn.fake-btn--secondary"
			)
			.attr("href");

		const number_feedbacks = $(element)
			.find("h2.fdbk-detail-list__title > span.SECONDARY")
			.text()
			.trim();

		const store_link = $(element)
			.find("div.x-store-information__header > a")
			.attr("href");

		seller_infos.push({
			seller: seller_name
				? seller_name
						.replace(/_/g, " ")
						.replace(/-/g, " ")
						.toUpperCase()
				: undefined,
			logotype: logotype,
			contact: contact,
			positive_feedback: positive_feedback[0] + "%",
			sold_items: sold_items,
			number_feedbacks: number_feedbacks
				.replace("(", "")
				.replace(")", ""),
			store_link: store_link,
		});
	});

	// Get product product_images
	let product_images = [];
	images.each((index, element) => {
		$(element)
			.find("button > img")
			.each((imgIndex, imgElement) => {
				const url = $(imgElement).attr("src");

				if (url) {
					product_images.push(url);
				}
			});
	});

	// Get product informations
	let product_info = [];
	product.each((index, element) => {
		const product_name = $(element)
			.find(
				"div.vim.x-item-title > h1.x-item-title__mainTitle > span.ux-textspans.ux-textspans--BOLD"
			)
			.text()
			.trim();

		const qtd_available = $(element)
			.find(
				"div#qtyAvailability > span.ux-textspans.ux-textspans--SECONDARY"
			)
			.text()
			.split(/(available)+/g);

		const quantity_available =
			qtd_available[0].trim().length > 0
				? qtd_available[0].trim().concat(" available")
				: "undefined";

		const qtd_sold = $(element)
			.find(
				"div#qtyAvailability > span.ux-textspans.ux-textspans--BOLD.ux-textspans--EMPHASIS"
			)
			.text()
			.split(/("sold")+/g);

		const quantity_sold =
			qtd_sold[0].trim().length > 0
				? qtd_sold[0].trim().concat(" sold")
				: "undefined";

		const price = $(element).find("div.x-price-primary").text().trim();

		const discounted_price = $(element)
			.find("div.x-bin-price__content > div.x-additional-info ")
			.text()
			.trim();

		const logistics_cost = $(element)
			.find("div.ux-labels-values.col-12.ux-labels-values--shipping")
			.text()
			.trim();

		const last_24_hours = $(element)
			.find("div.vi-notify-new-bg-dBtm > span")
			.text()
			.trim();

		const delivery_global = $(element)
			.find(
				"div.ux-labels-values.col-12.ux-labels-values__column-last-row.ux-labels-values--deliverto"
			)
			.text()
			.trim();

		// Use this when the domain selected is different then global
		const delivery_local = $(element)
			.find(
				"td.ux-table-section__cell > span.ux-textspans > span.ux-textspans.ux-textspans--BOLD"
			)
			.text()
			.trim();

		const return_period = $(element)
			.find(
				"div.ux-labels-values.col-12.ux-labels-values__column-last-row.ux-labels-values--returns > div.ux-labels-values__values.col-9"
			)
			.text()
			.trim();

		const description = $(element)
			.find("h1.x-item-title__mainTitle > span")
			.text()
			.trim();

		const upc = $(
			"div#viTabs_0_is > div.ux-layout-section-module-evo__container > div.ux-layout-section-module-evo > div.ux-layout-section-evo.ux-layout-section--features > div.ux-layout-section-evo__item.ux-layout-section-evo__item--table-view > div.ux-layout-section-evo__row > div.ux-layout-section-evo__col > dl.ux-labels-values.ux-labels-values--inline.col-6.ux-labels-values--upc > dd.ux-labels-values__values > div.ux-labels-values__values-content"
		)
			.text()
			.trim();

		const aen_code = $(element)
			.find(
				"dl.ux-labels-values.ux-labels-values--inline.col-6.ux-labels-values__column-last-row.ux-labels-values--ean > dd.ux-labels-values__values > div.ux-labels-values__values-content > div > span.ux-textspans"
			)
			.text()
			.trim();

		const shipping = $(element)
			.find(
				"div.ux-labels-values__values-content > div > span.ux-textspans.ux-textspans--SECONDARY"
			)
			.text()
			.trim();

		product_info.push({
			product_id: id,
			product_name: product_name.replace(/_/g, " ").replace(/-/g, " "),
			link: link,
			quantity_available:
				quantity_available === "undefined"
					? "1"
					: quantity_available.match(/\d+/)?.[0] || "1",
			quantity_sold:
				typeof quantity_sold === "undefined" ||
				quantity_sold === null ||
				quantity_sold === "undefined"
					? "uninformed"
					: quantity_sold.match(/\d+/)?.[0],
			price:
				price.length > 0
					? price.replace(/[\r\n\t]/gm, "")
					: discounted_price.replace(/[\r\n\t]/gm, ""),
			discounted_price: discounted_price,
			logistics_cost: logistics_cost,
			last_24_hours: last_24_hours,
			delivery:
				delivery_global.length > 0
					? delivery_global
					: delivery_local.length > 0
					? delivery_local
					: "uninformed",
			return_period: return_period.substring(
				0,
				return_period.indexOf(" ")
			),
			description: description.replace(/_/g, " ").replace(/-/g, " "),

			upc:
				upc && upc.length > 0
					? upc
					: aen_code && aen_code.length > 0
					? aen_code
					: "uninformed",
			aen: aen_code && aen_code.length > 0 ? aen_code : "uninformed",
			shipping: shipping,
			product_images: product_images,
			seller_infos: seller_infos,
		});
	});

	// Free up Cheerio memory
	$.root().empty();

	return product_info;
}

export default class ProductsController {
	static async getProducts(req, res) {
		let country;
		if (
			typeof req.query.country === "string" &&
			req.query.country !== null &&
			req.query.country.trim()
		) {
			country = req.query.country
				.trim()
				.toLowerCase()
				.replace(/\s+/g, " ");
		} else {
			country = "us";
		}

		if (!subdomainsMap[country]) {
			country = "us";
		}
		const domain = subdomainsMap[country] || subdomainsMap["us"] || SERVER;

		const page_number = req.query.page_number || 1;

		if (page_number > 1) {
			return res.status(404).json({
				error: "[404] Not found",
				details: "Page number not found. We only support the page 1.",
			});
		}

		const buy_now = false || req.query.buy_now;

		let { product_name } = req.query;
		if (typeof product_name !== "string") {
			return res.status(400).json({
				error: "Invalid product name",
				details: "Product name must be a string",
			});
		}

		const headers = req.headers["x-api-key"];
		const api_key = Buffer.from(headers, "base64").toString();

		if (api_key === API_KEY) {
			let link = `${domain}/sch/i.html?_nkw=${product_name}&_sacat=0&_from=R33&_ipg=240&_sop=12`;

			if (buy_now == true) {
				link.concat("&LH_BIN=1");
			}

			if (
				typeof product_name === "string" &&
				product_name.length >= MINIMUM_OF_LETTERS
			) {
				axios(link)
					.then((response) => {
						const html = response.data;
						const $ = cheerio.load(html);
						const ebay_products = extractProductList(
							$,
							product_name
						);
						res.json(ebay_products);
					})
					.catch((err) => {
						res.json({
							error: `Unable to search ${product_name} on server`,
							details: `${err}`,
						});
					});
			} else {
				res.status(412).json({
					error: "[412] Precondition failed",
					details: "Provide a product name",
				});
			}
		} else {
			res.status(412).json({
				error: "[412] Precondition failed",
				details: "Provide Ebay Scraper API_KEY",
			});
		}
	}

	static async getProductById(req, res) {
		const { id } = req.params;
		const sanitizedId = id.replace(/[^a-zA-Z0-9]/g, "");

		let country;
		if (
			typeof req.query.country === "string" &&
			req.query.country !== null &&
			req.query.country.trim()
		) {
			country = req.query.country
				.trim()
				.toLowerCase()
				.replace(/\s+/g, " ");
		} else {
			country = "us";
		}

		if (!subdomainsMap[country]) {
			country = "us";
		}

		const domain = subdomainsMap[country] || subdomainsMap["us"] || SERVER;

		const headers = req.headers["x-api-key"];
		const api_key = Buffer.from(headers, "base64").toString();

		if (api_key === API_KEY) {
			const link = `${domain}/itm/${sanitizedId}`;

			// Concurrency limit for product details
			limit(() => axios.get(link))
				.then((response) => {
					const html = response.data;
					const $ = cheerio.load(html);

					const product_info = extractProductInfo($, id, link);

					if (product_info.length == 0) {
						// Fallback: try to find it in the US if you didn't find it in the original country
						if (country !== "us") {
							const usDomain = subdomainsMap["us"];
							const usLink = `${usDomain}/itm/${sanitizedId}`;
							limit(() => axios.get(usLink))
								.then((usResponse) => {
									const usHtml = usResponse.data;
									const $us = cheerio.load(usHtml);
									const usProductInfo = extractProductInfo(
										$us,
										id,
										usLink
									);
									if (usProductInfo.length == 0) {
										res.status(404).json({
											error: "[404] Not found",
											details: `The product ${id} is not available through the subdomain ${domain} in ${country.toUpperCase()} nor in US.`,
										});
									} else {
										res.json(usProductInfo);
									}
								})
								.catch((usErr) => {
									res.status(404).json({
										error: "[404] Not found",
										details: `The product ${id} is not available through the subdomain ${domain} in ${country.toUpperCase()} nor in US.`,
									});
								});
						} else {
							res.status(404).json({
								error: "[404] Not found",
								details: `The product ${id} is not available through the subdomain ${domain} in ${country.toUpperCase()}.`,
							});
						}
						return;
					} else {
						res.json(product_info);
					}
				})
				.catch((err) => {
					res.json({
						error: `Unable to get product by id ${id} on server`,
						details: `${err}`,
					});
				})
				.catch((err) => {
					console.error("Unhandled error in limit(axios.get):", err);
				});
		} else {
			res.status(412).json({
				error: "[412] Precondition failed",
				details: "Provide Ebay Scraper API_KEY",
			});
		}
	}
}
