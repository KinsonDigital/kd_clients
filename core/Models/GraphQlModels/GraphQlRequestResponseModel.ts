import type { ErrorModel } from "./ErrorModel.ts";

/**
 * Represents a request response from a GraphQL request.
 */
export interface GraphQlRequestResponseModel {
	/**
	 * The data returned from the request.
	 */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	data: any;

	/**
	 * The message returned from the request.
	 */
	message?: string;

	/**
	 * The errors returned from the request.
	 */
	errors?: ErrorModel[];
}
