import axios from "axios";
import axiosRetry from "axios-retry";
import * as cheerio from "cheerio";
import pLimit from "p-limit";
import dotenv from "dotenv";

import { validateApiKey } from "../utils/auth.js";

// Define .env config
dotenv.config();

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
	philippines: "https://www.ebay.ph",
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
	poland: "https://www.ebay.pl",
	singapore: "https://www.ebay.com.sg",
	spain: "https://www.ebay.es",
	switzerland: "https://www.ebay.ch",
	"united kingdom": "https://www.ebay.co.uk",
};

function extractProductList($, product_name) {
	const products = $("li.s-item.s-item__pl-on-bottom");
	const ebay_products = [];

	products.each((_, element) => {
		const getText = (selector) => $(element).find(selector).text().trim();
		const getAttr = (selector, attr) =>
			$(element).find(selector).attr(attr);

		const url = getAttr("a.s-item__link", "href");
		let id;
		if (url) {
			const match = url.match(/\/itm\/(\d+)/);
			id = match ? match[1] : undefined;
		}

		ebay_products.push({
			product_id: id,
			name: (getText("div.s-item__title") || product_name).toUpperCase(),
			condition: getText(
				"div.s-item__subtitle > span.SECONDARY_INFO"
			).toUpperCase(),
			price: getText("span.s-item__price").toUpperCase(),
			discount: (
				getText("span.s-item__discount.s-item__discount > span.BOLD") ||
				"uninformed"
			).toUpperCase(),
			product_location: (
				getText("span.s-item__location.s-item__itemLocation") ||
				getText(
					"span.s-item__location.s-item__itemLocation > span.ITALIC"
				) ||
				"uninformed"
			).toUpperCase(),
			logistics_cost: getText(
				"span.s-item__shipping.s-item__logisticsCost"
			).toUpperCase(),
			description: getText("div.s-item__subtitle").toUpperCase(),
			sales_potential:
				getText(
					"div.s-item__detail.s-item__detail--primary > span.s-item__hotness.s-item__itemHotness > span.BOLD"
				) || "uninformed",
			link: url,
			reviews: getAttr("div.s-item__reviews > a", "href"),
			thumbnail: getAttr("div.s-item__image-wrapper > img", "src"),
		});
	});

	// Remove first two elements if they are not products (legacy logic)
	ebay_products.splice(0, 2);

	$.root().empty();
	return ebay_products;
}

function extractProductInfo($, id, link) {
	const getText = (el, selector) => el.find(selector).text().trim();
	const getAttr = (el, selector, attr) => el.find(selector).attr(attr);

	const product = $("div.main-container");
	const seller = $("div#STORE_INFORMATION");
	const images = $("div.ux-image-grid.no-scrollbar");

	// Seller info
	const seller_infos = [];
	seller.each((_, element) => {
		const seller_name = getAttr(
			$(element),
			"div.x-store-information__store-name-wrapper > h2",
			"title"
		);
		const positive_feedback = getText(
			$(element),
			"div.x-store-information__store-name-wrapper > h4.x-store-information__highlights > span.ux-textspans"
		).split("%");
		seller_infos.push({
			seller: seller_name
				? seller_name.replace(/[_-]/g, " ").toUpperCase()
				: undefined,
			logotype: getAttr(
				$(element),
				"img.x-store-information__logo",
				"src"
			),
			contact: getAttr(
				$(element),
				"div.x-store-information__cta-container > a.ux-call-to-action.fake-btn.fake-btn--secondary",
				"href"
			),
			positive_feedback: positive_feedback[0] + "%",
			sold_items: getText(
				$(element),
				"div.x-store-information__store-name-wrapper > h4.x-store-information__highlights > span.ux-textspans.ux-textspans--SECONDARY"
			),
			number_feedbacks: getText(
				$(element),
				"h2.fdbk-detail-list__title > span.SECONDARY"
			).replace(/[()]/g, ""),
			store_link: getAttr(
				$(element),
				"div.x-store-information__header > a",
				"href"
			),
		});
	});

	// Product images
	const product_images = [];
	images.find("button > img").each((_, imgElement) => {
		const url = $(imgElement).attr("src");
		if (url) product_images.push(url);
	});

	// Product info
	const product_info = [];
	product.each((_, element) => {
		const product_name = getText(
			$(element),
			"div.vim.x-item-title > h1.x-item-title__mainTitle > span.ux-textspans.ux-textspans--BOLD"
		);
		const qtd_available = getText(
			$(element),
			"div#qtyAvailability > span.ux-textspans.ux-textspans--SECONDARY"
		).split(/(available)+/g);
		const quantity_available =
			qtd_available[0].trim().length > 0
				? qtd_available[0].trim().concat(" available")
				: "undefined";
		const qtd_sold = getText(
			$(element),
			"div#qtyAvailability > span.ux-textspans.ux-textspans--BOLD.ux-textspans--EMPHASIS"
		).split(/("sold")+/g);
		const quantity_sold =
			qtd_sold[0].trim().length > 0
				? qtd_sold[0].trim().concat(" sold")
				: "undefined";
		const price = getText($(element), "div.x-price-primary");
		const discounted_price = getText(
			$(element),
			"div.x-bin-price__content > div.x-additional-info "
		);
		const logistics_cost = getText(
			$(element),
			"div.ux-labels-values.col-12.ux-labels-values--shipping"
		);
		const last_24_hours = getText(
			$(element),
			"div.vi-notify-new-bg-dBtm > span"
		);
		const delivery_global = getText(
			$(element),
			"div.ux-labels-values.col-12.ux-labels-values__column-last-row.ux-labels-values--deliverto"
		);
		const delivery_local = getText(
			$(element),
			"td.ux-table-section__cell > span.ux-textspans > span.ux-textspans.ux-textspans--BOLD"
		);
		const return_period = getText(
			$(element),
			"div.ux-labels-values.col-12.ux-labels-values__column-last-row.ux-labels-values--returns > div.ux-labels-values__values.col-9"
		);
		const description = getText(
			$(element),
			"h1.x-item-title__mainTitle > span"
		);
		const upc = $(
			"div#viTabs_0_is > div.ux-layout-section-module-evo__container > div.ux-layout-section-module-evo > div.ux-layout-section-evo.ux-layout-section--features > div.ux-layout-section-evo__item.ux-layout-section-evo__item--table-view > div.ux-layout-section-evo__row > div.ux-layout-section-evo__col > dl.ux-labels-values.ux-labels-values--inline.col-6.ux-labels-values--upc > dd.ux-labels-values__values > div.ux-labels-values__values-content"
		)
			.text()
			.trim();
		const aen_code = getText(
			$(element),
			"dl.ux-labels-values.ux-labels-values--inline.col-6.ux-labels-values__column-last-row.ux-labels-values--ean > dd.ux-labels-values__values > div.ux-labels-values__values-content > div > span.ux-textspans"
		);
		const shipping = getText(
			$(element),
			"div.ux-labels-values__values-content > div > span.ux-textspans.ux-textspans--SECONDARY"
		);

		const condition = getText(
			$(element),
			"div.vim.x-item-condition > div.x-item-condition-text > div.ux-icon-text > span.ux-icon-text__text > span.clipped"
		);

		product_info.push({
			product_id: id,
			product_name: product_name.replace(/[_-]/g, " "),
			condition: condition,
			link: link,
			quantity_available:
				quantity_available === "undefined"
					? "1"
					: quantity_available.match(/\d+/)?.[0] || "1",
			quantity_sold:
				!quantity_sold || quantity_sold === "undefined"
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
					: null,
			return_period: return_period.substring(
				0,
				return_period.indexOf(" ")
			),
			description: description.replace(/[_-]/g, " "),
			upc:
				upc && upc.length > 0
					? upc
					: aen_code && aen_code.length > 0
					? aen_code
					: null,
			aen: aen_code && aen_code.length > 0 ? aen_code : null,
			shipping: shipping,
			product_images: product_images,
			seller_infos: seller_infos,
		});
	});

	$.root().empty();
	return product_info;
}

function normalizeCountryQuery(queryCountry) {
	let country;
	if (
		typeof queryCountry === "string" &&
		queryCountry !== null &&
		queryCountry.trim()
	) {
		country = queryCountry.trim().toLowerCase().replace(/\s+/g, " ");
	} else {
		country = "us";
	}

	if (!subdomainsMap[country]) {
		country = "us";
	}

	return country;
}

export default class ProductsController {
	static async getProducts(req, res) {
		try {
			validateApiKey(req.headers["x-api-key"]);

			const country = normalizeCountryQuery(req.query.country);
			const domain =
				subdomainsMap[country] || subdomainsMap["us"] || SERVER;
			const buy_now = false || req.query.buy_now;

			let { product_name } = req.query;
			if (typeof product_name !== "string") {
				return res.status(400).json({
					error: "Invalid product name",
					details: "Product name must be a string",
				});
			}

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
		} catch (err) {
			const status =
				err.message.includes("API_KEY") ||
				err.message.includes("x-api-key")
					? 412
					: 500;
			res.status(status).json({
				error:
					status === 412
						? "[412] Precondition failed"
						: "Unable to get products on server",
				details: `${err.message}`,
			});
		}
	}

	static async getProductById(req, res) {
		try {
			validateApiKey(req.headers["x-api-key"]);

			const { id } = req.params;
			const sanitizedId = id.replace(/[^a-zA-Z0-9]/g, "");
			const country = normalizeCountryQuery(req.query.country);
			const domain =
				subdomainsMap[country] || subdomainsMap["us"] || SERVER;

			// Create a list of domains to try
			// Start with the requested country
			const triedDomains = new Set();
			const domainsToTry = [];
			if (subdomainsMap[country]) {
				domainsToTry.push(subdomainsMap[country]);
				triedDomains.add(subdomainsMap[country]);
			}

			// Add the other domains, without repeating
			for (const key in subdomainsMap) {
				const dom = subdomainsMap[key];
				if (!triedDomains.has(dom)) {
					domainsToTry.push(dom);
					triedDomains.add(dom);
				}
			}

			// Add SERVER if not in the list
			if (SERVER && !triedDomains.has(SERVER)) {
				domainsToTry.push(SERVER);
			}

			let found = false;
			let lastError = null;
			let foundDomain = null;
			let foundProductInfo = null;

			for (const domain of domainsToTry) {
				// First, try {domain}/itm/{id}
				let link = `${domain}/itm/${sanitizedId}`;
				try {
					let html = (await limit(() => axios.get(link)))?.data;
					let $ = cheerio.load(html);
					let product_info = extractProductInfo($, id, link);
					if (product_info && product_info.length > 0) {
						foundDomain = domain;
						foundProductInfo = product_info;
						break;
					}
				} catch (err) {
					lastError = err;
					// If not found, try {domain}/p/{id}
					try {
						link = `${domain}/p/${sanitizedId}`;
						const html = (await limit(() => axios.get(link)))?.data;
						const $ = cheerio.load(html);
						const product_info = extractProductInfo($, id, link);
						if (product_info && product_info.length > 0) {
							foundDomain = domain;
							foundProductInfo = product_info;
							break;
						}
					} catch (err2) {
						lastError = err2;
						// Keep trying in the next domains
					}
				}
			}

			if (foundProductInfo) {
				const requestedDomain =
					subdomainsMap[country] || subdomainsMap["us"] || SERVER;

				// Check if the found domain is a US domain
				const usDomains = [subdomainsMap["us"], subdomainsMap["usa"]];
				const found_in_global_store = usDomains.includes(foundDomain);

				let request_info = {
					requested_domain: requestedDomain,
					found_in_domain: foundDomain,
					found_in_global_store: found_in_global_store,
					found_in_requested_domain: foundDomain === requestedDomain,
				};

				if (foundDomain !== requestedDomain) {
					request_info.message = `The product is probably no longer available on ${requestedDomain}, but is available on ${foundDomain}.`;
				}

				foundProductInfo.push(request_info);

				return res.json(foundProductInfo);
			}

			// If you did not find it in any domain
			return res.status(404).json({
				error: "[404] Not found",
				details: `The product ${id} was not found in any supported eBay subdomain.`,
				lastError: lastError ? `${lastError}` : undefined,
			});
		} catch (err) {
			const status =
				err.message.includes("API_KEY") ||
				err.message.includes("x-api-key")
					? 412
					: 500;
			res.status(status).json({
				error:
					status === 412
						? "[412] Precondition failed"
						: "Unable to get product by id on server",
				details: `${err.message}`,
			});
		}
	}
}
