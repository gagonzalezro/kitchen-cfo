import { z } from "zod";

export const updateModuleSettingsSchema = z.object({
  enabled: z.boolean(),
});

export type UpdateModuleSettingsInput = z.infer<typeof updateModuleSettingsSchema>;
