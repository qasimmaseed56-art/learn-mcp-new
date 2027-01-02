import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { jwt, organization } from "better-auth/plugins";
import { fetchClientMetadata, isTrustedClient } from "./client-metadata.ts";
import { companiesOf, ensureCompany, roleOf } from "./companies.ts";

// What an app may ask for. offline_access lets it stay signed in with a refresh token.
export const NOTE_SCOPES = ["notes:read", "notes:write"];

type Settings = {
	db: D1Database;
	secret: string;
	// The server's own address, without a path.
	url: string;
};

// The sign-in server. It shares this Worker with the MCP server, but does another job:
// it checks passwords and hands out tokens. The MCP server only checks the tokens.
export function createAuth({ db, secret, url }: Settings) {
	return betterAuth({
		appName: "Customer notes",
		baseURL: url,
		basePath: "/api/auth",
		secret,
		// Users, sessions, companies and tokens live in D1.
		database: db as BetterAuthOptions["database"],

		// Better Auth saves a hash of each password, never the password.
		emailAndPassword: { enabled: true, minPasswordLength: 10 },

		// Slows down anybody who tries one password after another.
		rateLimit: {
			enabled: true,
			storage: "database",
			customRules: {
				"/sign-in/email": { window: 60, max: 10 },
				"/sign-up/email": { window: 60, max: 10 },
			},
		},
		advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },

		databaseHooks: {
			session: {
				create: {
					// At the first sign-in, a person with no company gets a personal one.
					before: async (session) => ({
						data: { ...session, activeOrganizationId: await ensureCompany(db, session.userId) },
					}),
				},
			},
		},

		plugins: [
			// Signs the tokens, and publishes the public keys that prove they are real.
			jwt({ disableSettingJwtHeader: true }),

			// Companies, and who belongs to them with which role.
			organization({ allowUserToCreateOrganization: false, creatorRole: "admin" }),

			// The OAuth server for MCP: sign-in page, consent page, tokens and metadata.
			mcp({
				resource: `${url}/mcp`, // A token is made for this address only.
				loginPage: "/sign-in",
				consentPage: "/consent",
				scopes: [...NOTE_SCOPES, "offline_access"],
				grantTypes: ["authorization_code", "refresh_token"],
				// The Worker builds this object again in each new copy, so don't repeat the setup query.
				resourceSeedScope: "process",

				// Somebody in two companies chooses one while they connect.
				postLogin: {
					page: "/choose-company",
					shouldRedirect: async ({ user, session, isContinuation }) => {
						const companies = await companiesOf(db, user.id);
						const chosen = companies.some((company) => company.id === session.activeOrganizationId);
						return !chosen || (companies.length > 1 && !isContinuation);
					},
					consentReferenceId: async ({ session }) => session.activeOrganizationId as string,
				},

				// The chosen company goes into the signed token. Nobody can change it there.
				customAccessTokenClaims: async ({ user, referenceId }) => {
					if (!user || !referenceId || !(await roleOf(db, referenceId, user.id))) {
						throw new APIError("FORBIDDEN", { message: "You are not a member of this company." });
					}
					return { org_id: referenceId };
				},
			}),

			// Lets Claude and ChatGPT introduce themselves. Any other app is refused, and
			// open registration (Dynamic Client Registration) stays off.
			cimd({
				metadataProfile: "mcp-2026-07-28",
				isMetadataDocumentUrlAllowed: isTrustedClient,
				fetchClientMetadataResource: fetchClientMetadata,
			}),
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;
