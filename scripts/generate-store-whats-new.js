const fs = require("fs");
const path = require("path");

const ROOT_DIR = path.join(__dirname, "..");
const STORE_SUBMISSION_DOCS_DIR = path.join("docs", "store-submission");
const DEFAULT_CHANGELOG_PATH = path.join(ROOT_DIR, "CHANGELOG.md");
const DEFAULT_OUTPUT_PATH = path.join(
    ROOT_DIR,
    STORE_SUBMISSION_DOCS_DIR,
    "WHATS_NEW_DRAFT.md"
);

const INCLUDED_SUBSECTIONS = new Set(["features", "bug fixes"]);

const VERSION_HEADING_REGEX =
    /^#{2,3}\s+\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?(?:\([^)]*\))?(?:\s+\((\d{4}-\d{2}-\d{2})\))?\s*$/;
const SUBSECTION_HEADING_REGEX = /^###\s+(.+?)\s*$/;
const BULLET_LINE_REGEX = /^[*+-]\s+(.+)$/;

const REF_TOKEN =
    "(?:\\[(?:#\\d+|[0-9a-f]{7,40})\\]\\([^)]+\\)|#\\d+|(?=[0-9a-f]*\\d)[0-9a-f]{7,40})";
const PAREN_REFS_REGEX = new RegExp(
    `\\s*\\(\\s*(?:(?:closes|fixes|resolves)\\s+)?${REF_TOKEN}(?:[\\s,]+(?:(?:closes|fixes|resolves)\\s+)?${REF_TOKEN})*\\s*\\)`,
    "gi"
);
const CLOSES_CLAUSE_REGEX = new RegExp(
    `,?\\s*(?:closes|fixes|resolves)\\s+${REF_TOKEN}(?:[\\s,]+${REF_TOKEN})*`,
    "gi"
);

const normalizeVersion = (rawVersion) => rawVersion.trim().replace(/^v/i, "");

const parseArgs = (argv) => {
    const options = {
        version: null,
        changelogPath: DEFAULT_CHANGELOG_PATH,
        outputPath: DEFAULT_OUTPUT_PATH,
        help: false,
    };

    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === "--") {
            continue;
        }
        if (arg === "-h" || arg === "--help") {
            options.help = true;
            continue;
        }
        if (arg === "--changelog") {
            const next = argv[i + 1];
            if (!next) {
                throw new Error("Missing value for --changelog");
            }
            options.changelogPath = path.resolve(next);
            i += 1;
            continue;
        }
        if (arg === "--output") {
            const next = argv[i + 1];
            if (!next) {
                throw new Error("Missing value for --output");
            }
            options.outputPath = path.resolve(next);
            i += 1;
            continue;
        }
        if (arg.startsWith("-")) {
            throw new Error(`Unknown option: ${arg}`);
        }
        if (options.version !== null) {
            throw new Error(`Unexpected extra argument: ${arg}`);
        }
        options.version = normalizeVersion(arg);
    }

    return options;
};

const printUsage = () => {
    console.log(
        [
            "Usage: node scripts/generate-store-whats-new.js [version] [options]",
            "",
            "Arguments:",
            "  version             Target version in CHANGELOG.md (defaults to latest)",
            "",
            "Options:",
            "  --changelog <path>  Path to CHANGELOG.md (default: CHANGELOG.md)",
            "  --output <path>     Path to output draft (default: docs/store-submission/WHATS_NEW_DRAFT.md)",
            "  -h, --help          Show this help message",
        ].join("\n")
    );
};

const parseChangelogVersions = (markdown) => {
    const lines = markdown.split(/\r?\n/);
    const versions = [];
    let currentVersion = null;
    let currentSubsection = null;

    for (const line of lines) {
        const versionMatch = line.match(VERSION_HEADING_REGEX);
        if (versionMatch) {
            currentVersion = {
                version: versionMatch[1],
                date: versionMatch[2] || null,
                entries: [],
            };
            versions.push(currentVersion);
            currentSubsection = null;
            continue;
        }

        if (!currentVersion) {
            continue;
        }

        const subsectionMatch = line.match(SUBSECTION_HEADING_REGEX);
        if (subsectionMatch) {
            currentSubsection = subsectionMatch[1].trim().toLowerCase();
            continue;
        }

        if (!currentSubsection || !INCLUDED_SUBSECTIONS.has(currentSubsection)) {
            continue;
        }

        const bulletMatch = line.match(BULLET_LINE_REGEX);
        if (bulletMatch) {
            currentVersion.entries.push(bulletMatch[1]);
        }
    }

    return versions;
};

const formatBulletItem = (rawText) => {
    let text = rawText.trim();

    // Remove parenthesized commit hash / issue / PR references.
    text = text.replace(PAREN_REFS_REGEX, "");

    // Remove trailing "closes #123" style clauses.
    text = text.replace(CLOSES_CLAUSE_REGEX, "");

    // Remove standalone commit hash or issue/PR Markdown links.
    text = text.replace(/\[[0-9a-f]{7,40}\]\([^)]+\)/gi, "");
    text = text.replace(/\[#\d+\]\([^)]+\)/g, "");

    // Replace any remaining Markdown links with their display text.
    text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

    // Clean up empty parentheses left after link removal.
    text = text.replace(/\s*\(\s*\)/g, "");

    // Unwrap release-please bold scope prefix such as "**renderer:** ".
    text = text.replace(/^\*\*([^*]+?):\*\*\s*/, "$1: ");

    // Normalize whitespace and punctuation spacing.
    text = text.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();

    if (!text) {
        return "";
    }

    // Capitalize the leading ASCII letter for Store-ready phrasing.
    return text.replace(/^[a-z]/, (char) => char.toUpperCase());
};

const extractFormattedEntries = (rawEntries) => {
    const seen = new Set();
    const formatted = [];

    for (const rawEntry of rawEntries) {
        const cleaned = formatBulletItem(rawEntry);
        if (!cleaned || seen.has(cleaned)) {
            continue;
        }
        seen.add(cleaned);
        formatted.push(cleaned);
    }

    return formatted;
};

const renderDraft = ({ version, date, items }) => {
    const metadataLines = [`- **Target version**: \`${version}\``];
    if (date) {
        metadataLines.push(`- **Release date**: \`${date}\``);
    }
    metadataLines.push("- **Source sections**: `Features`, `Bug Fixes`");

    const hasItems = items.length > 0;
    if (hasItems) {
        metadataLines.push(`- **Extracted items**: ${items.length}`);
    } else {
        metadataLines.push(
            "- **User-facing changes**: None (`no user-facing changes`)"
        );
    }

    const englishBody = hasItems
        ? items.map((item) => `- ${item}`).join("\n")
        : "No user-facing changes in this release.";

    const japanesePlaceholder = hasItems
        ? "<!-- TODO: Translate the English draft above into Japanese before pasting into docs/store-submission/STORE_SUBMISSION.md. -->"
        : "<!-- TODO: Fill in the Japanese note if Store submission is needed (no user-facing changes in this release). -->";

    return [
        "# Store What's New Draft",
        "",
        "> Generated from `CHANGELOG.md` by `pnpm run generate-store-whats-new`.",
        "> Review and edit this draft, fill in the Japanese translation, and paste into `docs/store-submission/STORE_SUBMISSION.md`.",
        "",
        ...metadataLines,
        "",
        "## What's new (English)",
        "",
        "```text",
        englishBody,
        "```",
        "",
        "## このバージョンの最新情報 (Japanese)",
        "",
        "```text",
        japanesePlaceholder,
        "```",
        "",
    ].join("\n");
};

const main = () => {
    let options;
    try {
        options = parseArgs(process.argv.slice(2));
    } catch (error) {
        console.error(`Error: ${error.message}`);
        printUsage();
        process.exit(1);
    }

    if (options.help) {
        printUsage();
        return;
    }

    if (!fs.existsSync(options.changelogPath)) {
        console.error(
            `Error: CHANGELOG file not found: ${options.changelogPath}`
        );
        process.exit(1);
    }

    const changelogText = fs.readFileSync(options.changelogPath, "utf-8");
    const versions = parseChangelogVersions(changelogText);

    if (versions.length === 0) {
        console.error(
            `Error: No version sections found in ${options.changelogPath}`
        );
        process.exit(1);
    }

    const targetSection = options.version
        ? versions.find((entry) => entry.version === options.version)
        : versions[0];

    if (!targetSection) {
        const available = versions.map((entry) => entry.version).join(", ");
        console.error(
            `Error: Version "${options.version}" was not found in ${options.changelogPath}. Available versions: ${available}`
        );
        process.exit(1);
    }

    const items = extractFormattedEntries(targetSection.entries);
    const draftContent = renderDraft({
        version: targetSection.version,
        date: targetSection.date,
        items,
    });

    fs.mkdirSync(path.dirname(options.outputPath), { recursive: true });
    fs.writeFileSync(options.outputPath, draftContent, "utf-8");

    console.log(
        `Store What's new draft generated for v${targetSection.version}: ${options.outputPath}`
    );
    if (items.length === 0) {
        console.log(
            `No user-facing changes (Features / Bug Fixes) found for v${targetSection.version}.`
        );
    } else {
        console.log(`Extracted ${items.length} user-facing item(s).`);
    }
};

main();
