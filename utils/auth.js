export function validateApiKey(headers) {
	if (!headers) {
		throw new Error("Missing x-api-key header");
	}
	const api_key = Buffer.from(headers, "base64").toString();
	if (api_key !== process.env.API_KEY) {
		throw new Error("Invalid Ebay Scraper API_KEY");
	}
	return true;
}
