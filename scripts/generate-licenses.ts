import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const rootDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const outputDir = path.join(rootDir, "public", "generated");
const outputFile = path.join(outputDir, "licenses.txt");
const headerFile = path.join(rootDir, "src", "assets", "license-header.txt");
const GENERATED_LICENSES_TITLE =
  "Record Dog で使用しているライブラリのライセンス一覧です。";

// Zod schema for package license information
const PackageSchema = z.object({
  name: z.string(),
  versions: z.array(z.string()),
  paths: z.array(z.string()).optional(),
  license: z.string().optional(),
  author: z.string().optional(),
  homepage: z.string().optional(),
  description: z.string().optional(),
});

const LicensesSchema = z.record(z.string(), z.array(PackageSchema));

function getPnpmInvocation() {
  if (process.env.npm_execpath) {
    return {
      command: process.execPath,
      args: [process.env.npm_execpath, "licenses", "list", "--json", "--prod"],
    };
  }

  return {
    command: process.platform === "win32" ? "pnpm.cmd" : "pnpm",
    args: ["licenses", "list", "--json", "--prod"],
  };
}

function normalizeLicenseJson(rawOutput: string) {
  const start = rawOutput.indexOf("{");
  const end = rawOutput.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("pnpm licenses output could not be parsed.");
  }

  const jsonStr = rawOutput.slice(start, end + 1);
  const parsed = JSON.parse(jsonStr);

  return LicensesSchema.parse(parsed);
}

function findLicenseFile(packageDir: string) {
  if (!packageDir || !existsSync(packageDir)) {
    return null;
  }

  const entries = readdirSync(packageDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);

  const preferredPatterns = [
    /^license$/i,
    /^license\./i,
    /^licence$/i,
    /^licence\./i,
    /^copying$/i,
    /^copying\./i,
    /^notice$/i,
    /^notice\./i,
  ];

  for (const pattern of preferredPatterns) {
    const match = entries.find((entry) => pattern.test(entry));

    if (match) {
      return path.join(packageDir, match);
    }
  }

  return null;
}

function formatPackages(sectionPackages: string[]) {
  return sectionPackages
    .sort((left, right) => left.localeCompare(right))
    .map((packageName) => `- ${packageName}`)
    .join("\n");
}

const pnpmInvocation = getPnpmInvocation();
const licenses = normalizeLicenseJson(
  execFileSync(pnpmInvocation.command, pnpmInvocation.args, {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 20,
  }),
);

const groupedSections = new Map<
  string,
  { licenseName: string; licenseBody: string; packages: string[] }
>();
const seenPackages = new Set<string>();

for (const packageGroup of Object.values(licenses)) {
  for (const pkg of packageGroup) {
    const packageId = `${pkg.name}@${pkg.versions.join(",")}`;

    if (seenPackages.has(packageId)) {
      continue;
    }

    seenPackages.add(packageId);

    const licenseFile = findLicenseFile(pkg.paths?.[0] || "");
    const licenseBody = licenseFile
      ? readFileSync(licenseFile, "utf8").trim()
      : [
          `License: ${pkg.license || "Unknown"}`,
          pkg.author ? `Author: ${pkg.author}` : null,
          pkg.homepage ? `Homepage: ${pkg.homepage}` : null,
          pkg.description ? `Description: ${pkg.description}` : null,
        ]
          .filter(Boolean)
          .join("\n");

    const key = createHash("sha256")
      .update(`${pkg.license || "Unknown"}\n${licenseBody}`)
      .digest("hex");

    const section = groupedSections.get(key) ?? {
      licenseName: pkg.license || "Unknown",
      licenseBody,
      packages: [],
    };

    section.packages.push(packageId);
    groupedSections.set(key, section);
  }
}

const header = existsSync(headerFile)
  ? readFileSync(headerFile, "utf8").trim() || null
  : null;
const sections = Array.from(groupedSections.values()).sort((left, right) =>
  left.packages[0].localeCompare(right.packages[0]),
);

const content = [
  header,
  GENERATED_LICENSES_TITLE,
  "",
  ...sections.map((section, index) =>
    [
      `=== ライセンス ${index + 1} / ${sections.length} ===`,
      `種類: ${section.licenseName}`,
      "対象パッケージ:",
      formatPackages(section.packages),
      "",
      section.licenseBody,
    ].join("\n"),
  ),
]
  .filter(Boolean)
  .join("\n\n");

mkdirSync(outputDir, { recursive: true });
writeFileSync(outputFile, `${content}\n`);
