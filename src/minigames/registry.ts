import { lazy } from "react";
import type { ComponentType } from "react";

export type MinigameFinishPayload = {
  score: number; // 0 - 1000
  durationMs: number;
  accuracy?: number;
};

export type MinigameProps = {
  activityId: string;
  config?: Record<string, unknown>;
  onFinish: (payload: MinigameFinishPayload) => void;
};

export type MinigameDefinition = {
  id: string;
  title: string;
  description: string;
  defaultConfig: Record<string, unknown>;
  component: ComponentType<MinigameProps>;
};

export const MINIGAME_REGISTRY: Record<string, MinigameDefinition> = {
  color_match: {
    id: "color_match",
    title: "Igualar color (RGB)",
    description: "Ajusta los canales para acercarte lo más posible al color objetivo.",
    defaultConfig: { rounds: 3 },
    component: lazy(() => import("./ColorMatchGame")),
  },
};
