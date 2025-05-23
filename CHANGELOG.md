# Change Log

## [Unreleased] or [Released on <date>]

### Added

### Fixed

### Changed

### Removed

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
