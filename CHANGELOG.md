# Change Log

## [Unreleased] or [Released on <date>]

### Added

### Fixed

### Changed

### Removed

## [Released on June 7, 2025]

### Added

-   Add concurrency control, automatic request retries, and memory optimizations across HTTP fetching and caching
-   Add axios-retry and p-limit dependencies
-   Improve getProductById by extracting parsing logic into a reusable function and adding a US domain fallback when a product isn’t found in the specified country.

### Fixed

-   Limit concurrent product detail requests to avoid server overload
-   Retry failed Axios requests up to 3 times with exponential backoff on network errors and HTTP 5xx/429 statuses
-   Optimize memory by increasing cache TTL, capping cache size, freeing Cheerio DOMs, and scheduling periodic garbage collection

### Changed

-   Destructure API_KEY from environment variables for consistency
-   Bump version to 3.0.0 and update start/dev scripts to include memory limits and debugging
-   Extract and centralize product and seller info parsing into a new extractProductInfo function to remove duplication
-   Refactor getProductById to use extractProductInfo and destructure request parameters for clarity

## [Released on May 22, 2025]

### Added

-   Validation of the `country` parameter to ensure that only valid subdomains are used, with fallback to "us" (USA) if invalid.
-   Support for accepting "us" or "usa" as the value for the `country` parameter instead of the full link.

### Changed

-   The default value for the `country` parameter is now "us" instead of the full link.
-   Adjusted the logic for obtaining the domain to use the mapped subdomain or the default.

## [Released on April 19, 2025]

### Fixed

-   Fixed a bug where the buy now filter was not being applied correctly in `GET /products`.

### Changed

-   Refactored subdomains array into a map for faster lookups.
-   Refactored UPC selector GET/products/{id}

### Removed

-   Removed unused page_number variable from GET/products search
