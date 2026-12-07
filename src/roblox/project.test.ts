import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { generateProject, staticChecks, type ProjectInput } from "./project";

const base: ProjectInput = {
  game: {
    slug: "star-shard-quest",
    gameName: "Star Shard Quest",
    coreLoop: "Collect star shards, upgrade a suit, and unlock new worlds.",
    progression: "Earn stardust through play to open each new world.",
    levels: ["Moon Meadow", "Comet Canyon", "Nebula Summit"],
    themePalette: "cosmic",
    collectibleName: "Star Shard",
    currencyName: "Stardust",
    upgradeName: "Space Suit",
  },
  products: [],
  generatedAt: "2026-11-30T12:00:00.000Z",
  sourceArtifactId: "art_test",
};

describe("generated Roblox design wiring", () => {
  it("uses the agent's theme, item names, resource, upgrade and level names in the place", () => {
    const files = generateProject(base);
    const config = files["src/shared/Config.lua"];
    const main = files["src/server/Main.server.lua"];
    const hud = files["src/client/Hud.client.lua"];
    expect(config).toContain('Config.themePalette = "cosmic"');
    expect(config).toContain('Config.collectibleName = "Star Shard"');
    expect(config).toContain('Config.currencyName = "Stardust"');
    expect(config).toContain('Config.upgradeName = "Space Suit"');
    expect(config).toContain('"Moon Meadow"');
    expect(main).toContain("seed.Name = Config.collectibleName");
    expect(main).toContain("Color3.fromRGB(Config.groundColor[1]");
    expect(main).toContain("Config.zones[data.level]");
    expect(hud).toContain('state.currencyName .. ": "');
    expect(hud).toContain("state.zoneName");
    expect(hud).toContain("state.upgradeName");
    expect(hud).toContain("Config.progression");
    const designCheck = staticChecks(files, []).find((check) => check.name === "Agent design shapes generated game theme and HUD");
    expect(designCheck?.result).toBe("pass");
  });

  it("keeps older designs on a valid garden default", () => {
    const files = generateProject({ ...base, game: { slug: "old-game", gameName: "Old Game", coreLoop: "Collect and upgrade", levels: [] } });
    expect(files["src/shared/Config.lua"]).toContain('Config.themePalette = "garden"');
    expect(files["src/shared/Config.lua"]).toContain('Config.currencyName = "Coins"');
    expect(staticChecks(files, []).find((check) => check.name === "Agent design shapes generated game theme and HUD")?.result).toBe("pass");
  });

  it.runIf(process.env.VENTUREOS_REAL_ROJO_SMOKE === "1")("builds the generated project with the installed Rojo tool", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ventureos-rojo-smoke-"));
    try {
      for (const [relative, contents] of Object.entries(generateProject(base))) {
        const target = path.join(dir, ...relative.split("/"));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, contents, "utf8");
      }
      const output = path.join(dir, "build", "place.rbxlx");
      fs.mkdirSync(path.dirname(output), { recursive: true });
      execFileSync("rojo", ["build", "default.project.json", "-o", output], { cwd: dir, stdio: "pipe" });
      expect(fs.statSync(output).size).toBeGreaterThan(10_000);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
