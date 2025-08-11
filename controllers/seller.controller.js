import axios from "axios";
import * as cheerio from "cheerio";
import dotenv from "dotenv";
import { validateApiKey } from "../utils/auth.js";

// Define .env config
dotenv.config();
const SERVER = process.env.SERVER_BASE_URL;
const MINIMUM_OF_LETTERS = 2;

export default class SellersController {
	static async getSellerProducts(req, res) {
		try {
			validateApiKey(req.headers["x-api-key"]);

			const page_number = req.query.page || 1;
			const seller_name = req.query.seller_name.toLowerCase();

			let domain = SERVER;

			const link = `https://www.ebay.com/sch/i.html?_dkr=1&iconV2Request=true&_blrs=recall_filtering&_ssn=${seller_name}&store_name=${seller_name}&_oac=1&_pgn=${page_number}&rt=nc&_ipg=240`;
			if (seller_name.length < MINIMUM_OF_LETTERS) {
				return res.status(412).json({
					error: "[412] Precondition failed",
					details: "Provide a seller name",
				});
			}

			const response = await axios.get(link);
			const html = response.data;
			const $ = cheerio.load(html);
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

				const price = $(element)
					.find("span.s-item__price")
					.text()
					.trim();

				const location = $(element)
					.find("span.s-item__location.s-item__itemLocation")
					.text()
					.trim();

				const logistics_cost = $(element)
					.find("span.s-item__shipping.s-item__logisticsCost")
					.text()
					.trim();

				const url = $(element).find("a.s-item__link").attr("href");

				const thumbnail = $(element)
					.find("div.s-item__image-wrapper > img")
					.attr("src");

				const sub = url.split("/");
				const id = sub[sub.indexOf("itm") + 1].substring(
					0,
					sub[sub.indexOf("itm") + 1].indexOf("?")
				);

				ebay_products.push({
					product_id: id,
					name:
						products_name.length > 0
							? products_name.toUpperCase()
							: "uninformed",
					condition: condition.toUpperCase(),
					price: price,
					product_location:
						location.length > 0
							? location.toUpperCase()
							: "uninformed",
					logistics_cost: logistics_cost.toUpperCase(),
					link: url,
					thumbnail: thumbnail,
				});
			});

			ebay_products.shift();
			ebay_products.shift();

			res.json(ebay_products);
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
						: "Unable to search seller products on server",
				details: `${err.message}`,
			});
		}
	}
}
