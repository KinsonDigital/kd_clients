import { writeFileSync } from "fs";
import getEnvVar from "../core/GetEnvVar.ts";
import pkgConfig from "../../../package.json" with { type: "json" };

const scriptFileName = new URL(import.meta.url).pathname.split("/").pop();

const outputFilePath = getEnvVar("GITHUB_OUTPUT", scriptFileName);

writeFileSync(outputFilePath, `version=${pkgConfig.version}\n`);

console.log(`The output 'version' has been set to '${pkgConfig.version}'.`);
