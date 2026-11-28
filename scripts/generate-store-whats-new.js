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

const JAPANESE_CHAR_REGEX =
    /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

const INTERNAL_SCOPES = new Set([
    "e2e",
    "ci",
    "release",
    "test",
    "tests",
    "lint",
    "build",
    "workflow",
    "workflows",
    "changelog",
    "chore",
    "deps",
    "scripts",
    "bench",
    "benchmark",
]);

const INTERNAL_KEYWORD_RULES = [
    {
        regex: /\be2e\b/i,
        reason: "matches internal keyword `e2e`",
    },
    {
        regex: /\bplaywright\b/i,
        reason: "matches internal keyword `playwright`",
    },
    {
        regex: /\bvitest\b/i,
        reason: "matches internal keyword `vitest`",
    },
    {
        regex: /(?<![a-z0-9])ci(?![a-z0-9])/i,
        reason: "matches internal keyword `CI`",
    },
    {
        regex: /\bgithub\s+actions?\b/i,
        reason: "matches internal keyword `GitHub Actions`",
    },
    {
        regex: /\b(?:es)?lint(?:er|ing)?\b/i,
        reason: "matches internal keyword `lint`",
    },
    {
        regex: /\bprettier\b/i,
        reason: "matches internal keyword `prettier`",
    },
    {
        regex: /\bchangelog\b/i,
        reason: "matches internal keyword `changelog`",
    },
    {
        regex: /\bconventional\s+commits?\b/i,
        reason: "matches internal keyword `conventional commits`",
    },
    {
        regex: /\btypecheck\b/i,
        reason: "matches internal keyword `typecheck`",
    },
    {
        regex: /\b(?:electron-builder|electron-vite)\b/i,
        reason: "matches internal build tooling",
    },
    {
        regex: /(?:\.github\/workflows\b|\b(?:github|ci|cd|release|pr|lint|test|build|deploy|publish)\s+workflows?\b|\bworkflows?\s+(?:file|trigger|job|config|yaml|yml|step|check|permission)s?\b)/i,
        reason: "matches internal keyword `workflow`",
    },
    {
        regex: /\brelease(?:-(?:please|notes|prep|readiness|workflow|pipeline|artifacts?)|\s+(?:prep|preparation|readiness|workflow|pipeline|notes|artifacts?|script|process|automation|build|tag|gate|check))s?\b/i,
        reason: "matches internal keyword `release`",
    },
    {
        regex: /\b(?:build\s+(?:script|config|configuration|pipeline|workflow|process|system|tooling|target|artifact|step|failure|error)s?|(?:win|windows|linux|mac|macos|appx|nsis)\s+build)\b/i,
        reason: "matches internal keyword `build`",
    },
    {
        regex: /(?:\b(?:unit|integration|e2e|smoke|regression|snapshot|flaky|failing)\s+tests?\b|\btests?\s+(?:suite|runner|harness|fixture|timeout|retry|retries|helper|config|coverage|script|case)s?\b|\b(?:add|fix|update|skip|stabilize|refactor)\s+(?:unit\s+|integration\s+|e2e\s+|smoke\s+|flaky\s+)?tests?\b|(?:E2E|ユニット|単体|結合|統合|Playwright|Vitest)テスト)/i,
        reason: "matches internal keyword `test`",
    },
];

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

const containsJapanese = (text) => JAPANESE_CHAR_REGEX.test(text);

const getInternalExclusionReason = (formattedText) => {
    const scopeMatch = formattedText.match(/^([A-Za-z0-9_,\-/]+):\s+(.+)$/);
    let bodyToCheck = formattedText;

    if (scopeMatch) {
        const rawScope = scopeMatch[1].toLowerCase();
        const scopeTokens = rawScope.split(/[,/]+/).filter(Boolean);
        if (
            scopeTokens.length > 0 &&
            scopeTokens.every((token) => INTERNAL_SCOPES.has(token))
        ) {
            return `internal scope \`${rawScope}\``;
        }
        bodyToCheck = scopeMatch[2];
    }

    for (const rule of INTERNAL_KEYWORD_RULES) {
        if (rule.regex.test(bodyToCheck)) {
            return rule.reason;
        }
    }

    return null;
};

const classifyEntries = (rawEntries) => {
    const seen = new Set();
    const englishItems = [];
    const needsTranslationItems = [];
    const excludedInternalItems = [];

    for (const rawEntry of rawEntries) {
        const cleaned = formatBulletItem(rawEntry);
        if (!cleaned || seen.has(cleaned)) {
            continue;
        }
        seen.add(cleaned);

        const internalReason = getInternalExclusionReason(cleaned);
        if (internalReason) {
            excludedInternalItems.push({
                text: cleaned,
                reason: internalReason,
            });
            continue;
        }

        if (containsJapanese(cleaned)) {
            needsTranslationItems.push(cleaned);
            continue;
        }

        englishItems.push(cleaned);
    }

    return {
        englishItems,
        needsTranslationItems,
        excludedInternalItems,
    };
};

const renderDraft = ({
    version,
    date,
    englishItems,
    needsTranslationItems = [],
    excludedInternalItems = [],
}) => {
    const metadataLines = [`- **Target version**: \`${version}\``];
    if (date) {
        metadataLines.push(`- **Release date**: \`${date}\``);
    }
    metadataLines.push("- **Source sections**: `Features`, `Bug Fixes`");

    const hasEnglishItems = englishItems.length > 0;
    const hasNeedsTranslation = needsTranslationItems.length > 0;
    const hasExcludedInternal = excludedInternalItems.length > 0;
    const hasUserFacingChanges = hasEnglishItems || hasNeedsTranslation;

    if (hasUserFacingChanges) {
        metadataLines.push(`- **Extracted items**: ${englishItems.length}`);
        if (hasNeedsTranslation) {
            metadataLines.push(
                `- **Needs translation**: ${needsTranslationItems.length}`
            );
        }
    } else {
        metadataLines.push(
            "- **User-facing changes**: None (`no user-facing changes`)"
        );
    }

    if (hasExcludedInternal) {
        metadataLines.push(
            `- **Excluded internal changes**: ${excludedInternalItems.length}`
        );
    }

    let englishBody;
    if (hasEnglishItems) {
        englishBody = englishItems.map((item) => `- ${item}`).join("\n");
    } else if (hasNeedsTranslation) {
        englishBody =
            '<!-- TODO: Translate the items in "Needs translation (要翻訳)" below into English. -->';
    } else {
        englishBody = "No user-facing changes in this release.";
    }

    const japanesePlaceholder = hasUserFacingChanges
        ? "<!-- TODO: Translate the English draft above into Japanese before pasting into docs/store-submission/STORE_SUBMISSION.md. -->"
        : "<!-- TODO: Fill in the Japanese note if Store submission is needed (no user-facing changes in this release). -->";

    const lines = [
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
    ];

    if (hasNeedsTranslation) {
        lines.push(
            "",
            "## Needs translation (要翻訳)",
            "",
            "> These entries contain Japanese text and were kept out of the English draft above. Translate them into English (and reuse for Japanese) as needed.",
            "",
            ...needsTranslationItems.map((item) => `- ${item}`)
        );
    }

    if (hasExcludedInternal) {
        lines.push(
            "",
            "## Excluded internal changes (除外した内部変更)",
            "",
            "> These entries were excluded as internal changes. Review and include them manually if any are user-facing.",
            "",
            ...excludedInternalItems.map(
                ({ text, reason }) => `- ${text} *(reason: ${reason})*`
            )
        );
    }

    lines.push("");

    return lines.join("\n");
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

    const { englishItems, needsTranslationItems, excludedInternalItems } =
        classifyEntries(targetSection.entries);
    const draftContent = renderDraft({
        version: targetSection.version,
        date: targetSection.date,
        englishItems,
        needsTranslationItems,
        excludedInternalItems,
    });

    fs.mkdirSync(path.dirname(options.outputPath), { recursive: true });
    fs.writeFileSync(options.outputPath, draftContent, "utf-8");

    console.log(
        `Store What's new draft generated for v${targetSection.version}: ${options.outputPath}`
    );
    if (englishItems.length === 0 && needsTranslationItems.length === 0) {
        console.log(
            `No user-facing changes (Features / Bug Fixes) found for v${targetSection.version}.`
        );
    } else {
        console.log(
            `Extracted ${englishItems.length} English item(s), ${needsTranslationItems.length} needing translation.`
        );
    }
    if (excludedInternalItems.length > 0) {
        console.log(
            `Excluded ${excludedInternalItems.length} internal change(s).`
        );
    }
};

if (require.main === module) {
    main();
}

module.exports = {
    parseArgs,
    parseChangelogVersions,
    formatBulletItem,
    containsJapanese,
    getInternalExclusionReason,
    classifyEntries,
    renderDraft,
};
