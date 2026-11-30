import { describe, expect, it } from "vitest";
import {
  isSafeDatabaseName,
  quoteIdentifier,
  quoteLiteral,
} from "./provisioning-sql-helpers.js";

describe("provisioning SQL helpers", () => {
  describe("quoteIdentifier", () => {
    it("quotes identifiers without changing their content", () => {
      expect(quoteIdentifier("development_security_test_app")).toBe(
        '"development_security_test_app"',
      );
    });

    it("doubles embedded double quotes", () => {
      expect(quoteIdentifier('role"name')).toBe('"role""name"');
    });
  });

  describe("quoteLiteral", () => {
    it("quotes literals without changing ordinary content", () => {
      expect(quoteLiteral("password-123")).toBe("'password-123'");
    });

    it("doubles embedded single quotes", () => {
      expect(quoteLiteral("owner's secret")).toBe("'owner''s secret'");
    });
  });

  describe("isSafeDatabaseName", () => {
    it("accepts lowercase PostgreSQL database names up to 63 characters", () => {
      expect(isSafeDatabaseName("a")).toBe(true);
      expect(isSafeDatabaseName("development_security_test_db_1")).toBe(true);
      expect(isSafeDatabaseName(`a${"b".repeat(62)}`)).toBe(true);
    });

    it("rejects empty, uppercase, punctuation, and overlong names", () => {
      expect(isSafeDatabaseName("")).toBe(false);
      expect(isSafeDatabaseName("Database")).toBe(false);
      expect(isSafeDatabaseName("database-name")).toBe(false);
      expect(isSafeDatabaseName(`a${"b".repeat(63)}`)).toBe(false);
    });
  });
});
