import { z } from "zod";

export const strategistSchema = z.object({
  batteryReserveSoc: z.number(),
  batteryEmergencyFloor: z.number(),
  generatorStartSoc: z.number(),
  generatorStopSoc: z.number(),
  precoolEnabled: z.boolean(),
  precoolStartHour: z.number(),
  precoolEndHour: z.number(),
  precoolTargetC: z.number(),
  holdLowC: z.number(),
  holdHighC: z.number(),
  deferrableStartHour: z.number(),
  deferrableEndHour: z.number(),
  shedDeferrableOnOutage: z.boolean(),
  chargeFromGrid: z.boolean(),
  chargeBatteryFromGenerator: z.boolean(),
  generatorOnOutage: z.boolean(),
  rationale: z.string(),
  risks: z.array(z.string()),
});

export const chaosSchema = z.object({
  scenarios: z
    .array(
      z.object({
        name: z.string(),
        outageStartHour: z.number(),
        outageDurationHours: z.number(),
        cloudStartHour: z.number(),
        cloudDurationHours: z.number(),
        cloudFactor: z.number(),
        doorOpenHours: z.array(z.number()),
        whyPlausible: z.string(),
      }),
    )
    .min(1)
    .max(4),
  rationale: z.string(),
});

export type StrategistOutput = z.infer<typeof strategistSchema>;
export type ChaosOutput = z.infer<typeof chaosSchema>;

export const strategistJsonSchema = {
  name: "dispatch_policy",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: [
      "batteryReserveSoc",
      "batteryEmergencyFloor",
      "generatorStartSoc",
      "generatorStopSoc",
      "precoolEnabled",
      "precoolStartHour",
      "precoolEndHour",
      "precoolTargetC",
      "holdLowC",
      "holdHighC",
      "deferrableStartHour",
      "deferrableEndHour",
      "shedDeferrableOnOutage",
      "chargeFromGrid",
      "chargeBatteryFromGenerator",
      "generatorOnOutage",
      "rationale",
      "risks",
    ],
    properties: {
      batteryReserveSoc: { type: "number" },
      batteryEmergencyFloor: { type: "number" },
      generatorStartSoc: { type: "number" },
      generatorStopSoc: { type: "number" },
      precoolEnabled: { type: "boolean" },
      precoolStartHour: { type: "number" },
      precoolEndHour: { type: "number" },
      precoolTargetC: { type: "number" },
      holdLowC: { type: "number" },
      holdHighC: { type: "number" },
      deferrableStartHour: { type: "number" },
      deferrableEndHour: { type: "number" },
      shedDeferrableOnOutage: { type: "boolean" },
      chargeFromGrid: { type: "boolean" },
      chargeBatteryFromGenerator: { type: "boolean" },
      generatorOnOutage: { type: "boolean" },
      rationale: { type: "string" },
      risks: { type: "array", items: { type: "string" } },
    },
  },
} as const;

export const chaosJsonSchema = {
  name: "chaos_scenarios",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["scenarios", "rationale"],
    properties: {
      rationale: { type: "string" },
      scenarios: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "name",
            "outageStartHour",
            "outageDurationHours",
            "cloudStartHour",
            "cloudDurationHours",
            "cloudFactor",
            "doorOpenHours",
            "whyPlausible",
          ],
          properties: {
            name: { type: "string" },
            outageStartHour: { type: "number" },
            outageDurationHours: { type: "number" },
            cloudStartHour: { type: "number" },
            cloudDurationHours: { type: "number" },
            cloudFactor: { type: "number" },
            doorOpenHours: { type: "array", items: { type: "number" } },
            whyPlausible: { type: "string" },
          },
        },
      },
    },
  },
} as const;
