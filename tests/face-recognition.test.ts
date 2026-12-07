import { describe, expect, it } from "vitest";
import {
  cosineSimilarity,
  FACE_DESCRIPTOR_LENGTH,
  FACE_MATCH_THRESHOLD,
  isValidDescriptor,
  normalizeVector,
} from "@/lib/face-recognition";

describe("Biometric Facial Descriptor Matching", () => {
  it("validates 128-dimension normalized descriptors", () => {
    const raw = Array.from({ length: FACE_DESCRIPTOR_LENGTH }, (_, i) => Math.sin(i + 1));
    const norm = normalizeVector(raw);
    expect(isValidDescriptor(norm)).toBe(true);
    expect(isValidDescriptor([1, 2, 3])).toBe(false);
  });

  it("matches identical/similar face descriptors above threshold and rejects distinct faces", () => {
    const personA = normalizeVector(
      Array.from({ length: FACE_DESCRIPTOR_LENGTH }, (_, i) => Math.sin(i * 0.4) + 0.2)
    );
    const personASlightlyNoisy = normalizeVector(
      personA.map((v, i) => v + (i % 2 === 0 ? 0.01 : -0.01))
    );
    const personB = normalizeVector(
      Array.from({ length: FACE_DESCRIPTOR_LENGTH }, (_, i) => Math.cos(i * 1.3) - 0.1)
    );

    expect(cosineSimilarity(personA, personASlightlyNoisy)).toBeGreaterThan(FACE_MATCH_THRESHOLD);
    expect(cosineSimilarity(personA, personB)).toBeLessThan(FACE_MATCH_THRESHOLD);
  });
});
