import { test } from "node:test";
import assert from "assert/strict";
import { NuGetClient } from "../PackageClients/NuGetClient.ts";

test("ctor |> when-invoked |> creates-and-sets-accept-header", () => {
	// Arrange
	const sut = new NuGetClient();

	// Act
	const actual = sut.getHeader("Accept");

	// Assert
	assert.deepStrictEqual(actual, "json");
});
