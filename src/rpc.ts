import { Rpc } from "@opencode/plugin/rpc"

// This is a transport, not another task store. Desktop retains the global board.
export const BoardBridge = Rpc.define({
  id: "opencode-board.bridge",
  events: {},
  methods: {
    poll: {
      input: { type: "object", properties: { clientID: { type: "string", minLength: 1 }, toolsEnabled: { type: "boolean" } }, required: ["clientID"], additionalProperties: false },
      output: {
        anyOf: [{ type: "null" }, { type: "object", properties: { cancel: { type: "string" } }, required: ["cancel"], additionalProperties: false }, {
          type: "object",
          properties: {
            id: { type: "string" },
            request: {
              type: "object",
              properties: { operation: { type: "string" }, input: { type: "object" }, sessionID: { type: "string" }, directory: { type: "string" }, model: { type: "object", properties: { id: { type: "string", minLength: 1 }, providerID: { type: "string", minLength: 1 }, variant: { type: "string" } }, required: ["id", "providerID"], additionalProperties: false } },
              required: ["operation", "input", "sessionID"],
              additionalProperties: false,
            },
          },
          required: ["id", "request"],
          additionalProperties: false,
        }],
      },
    },
    complete: { input: { type: "object", properties: { clientID: { type: "string" }, id: { type: "string" }, result: {}, error: { type: "string" } }, required: ["clientID", "id"], additionalProperties: false }, output: { type: "null" } },
    github: {
      input: { type: "object", properties: { owner: { type: "string", minLength: 1, maxLength: 100 }, repo: { type: "string", minLength: 1, maxLength: 100 }, number: { type: "integer", minimum: 1 } }, required: ["owner", "repo", "number"], additionalProperties: false },
      output: { type: "object", properties: { state: { type: "string", enum: ["open", "closed"] }, draft: { type: "boolean" }, merged: { type: "boolean" }, title: { type: "string" }, htmlUrl: { type: "string" }, updatedAt: { type: "string" }, reviews: { type: "array", items: { type: "object", properties: { reviewer: { type: "string" }, state: { type: "string" }, submittedAt: { type: "string" } }, required: ["reviewer", "state", "submittedAt"], additionalProperties: false } }, fingerprint: { type: "string" } }, required: ["state", "draft", "merged", "title", "htmlUrl", "updatedAt", "reviews", "fingerprint"], additionalProperties: false },
    },
  },
})
