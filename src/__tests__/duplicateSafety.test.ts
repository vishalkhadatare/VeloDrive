import { describe, expect, it } from "vitest";
import {
  getSafeDuplicateSummary,
  isDriverOrSystemPath,
} from "@/lib/duplicateSafety";
import type { DuplicateGroup } from "@/types/storage";

describe("duplicateSafety", () => {
  it("excludes Windows system folders and hardware drivers", () => {
    expect(
      isDriverOrSystemPath("C:\\Windows\\System32\\drivers\\ntfs.sys")
    ).toBe(true);
    expect(isDriverOrSystemPath("C:\\Drivers\\Realtek\\audio.inf")).toBe(true);
    expect(isDriverOrSystemPath("D:\\Games\\Mod\\nvapi64.dll")).toBe(true);
    expect(isDriverOrSystemPath("C:\\NVIDIA\\Display\\setup.cat")).toBe(true);
    expect(
      isDriverOrSystemPath(
        "C:\\Users\\visha\\AppData\\Local\\Microsoft\\Edge\\data.bin"
      )
    ).toBe(true);
    expect(isDriverOrSystemPath("D:\\toolchains\\cargo\\bin\\cargo.exe")).toBe(
      true
    );

    expect(isDriverOrSystemPath("D:\\Photos\\holiday_copy.jpg", false)).toBe(
      false
    );
    expect(isDriverOrSystemPath("C:\\Users\\visha\\Documents\\notes.pdf")).toBe(
      false
    );
  });

  it("filters protected groups and computes surplus duplicate count keeping 1 copy", () => {
    const groups: DuplicateGroup[] = [
      {
        hash: "h-driver",
        sizeBytes: 5000,
        copyCount: 2,
        recoverableBytes: 5000,
        category: "other",
        files: [
          {
            path: "C:\\Drivers\\Net\\e1d.sys",
            name: "e1d.sys",
            parentDir: "C:\\Drivers\\Net",
            sizeBytes: 5000,
            category: "other",
            modifiedAt: 100,
            isProtected: true,
          },
          {
            path: "D:\\Backup\\Drivers\\e1d.sys",
            name: "e1d.sys",
            parentDir: "D:\\Backup\\Drivers",
            sizeBytes: 5000,
            category: "other",
            modifiedAt: 200,
            isProtected: false,
          },
        ],
      },
      {
        hash: "h-user",
        sizeBytes: 2048,
        copyCount: 3,
        recoverableBytes: 4096,
        category: "images",
        files: [
          {
            path: "D:\\Photos\\pic_keep.jpg",
            name: "pic_keep.jpg",
            parentDir: "D:\\Photos",
            sizeBytes: 2048,
            category: "images",
            modifiedAt: 10,
            isProtected: false,
          },
          {
            path: "D:\\Photos\\pic_dup1.jpg",
            name: "pic_dup1.jpg",
            parentDir: "D:\\Photos",
            sizeBytes: 2048,
            category: "images",
            modifiedAt: 20,
            isProtected: false,
          },
          {
            path: "D:\\Photos\\pic_dup2.jpg",
            name: "pic_dup2.jpg",
            parentDir: "D:\\Photos",
            sizeBytes: 2048,
            category: "images",
            modifiedAt: 30,
            isProtected: false,
          },
        ],
      },
    ];

    const res = getSafeDuplicateSummary(groups);
    expect(res.safeGroups).toHaveLength(1);
    expect(res.surplusCount).toBe(2);
    expect(res.totalRecoverableBytes).toBe(4096);
    expect(res.excludedFilesCount).toBe(2);
    expect(res.surplusFiles.map((f) => f.path)).toEqual([
      "D:\\Photos\\pic_dup1.jpg",
      "D:\\Photos\\pic_dup2.jpg",
    ]);
  });
});
