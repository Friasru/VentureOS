import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultDbPath } from "./db";
import { workDir } from "./robloxBuild";

describe("persistent database location", () => {
  it("uses an explicit database path first", () => {
    expect(defaultDbPath({ VENTUREOS_DB_PATH: "D:/venture/owned.db", RAILWAY_VOLUME_MOUNT_PATH: "/data" }, "C:/app"))
      .toBe("D:/venture/owned.db");
  });

  it("stores the database on an attached Railway volume", () => {
    expect(defaultDbPath({ RAILWAY_VOLUME_MOUNT_PATH: "/data" }, "/app")).toBe(path.join("/data", "ventureos.db"));
  });

  it("keeps the existing local data folder default", () => {
    expect(defaultDbPath({}, "/app")).toBe(path.join("/app", "data", "ventureos.db"));
  });

  it("stores generated media and project files on the same persistent volume", () => {
    expect(workDir({ RAILWAY_VOLUME_MOUNT_PATH: "/data" }, "/app")).toBe(path.join("/data", "work"));
  });
});
