import { lazy } from "react";
import type { ComponentType, LazyExoticComponent } from "react";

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

export type MinigameComponent =
  | ComponentType<MinigameProps>
  | LazyExoticComponent<ComponentType<MinigameProps>>;

export type MinigameDefinition = {
  id: string;
  title: string;
  description: string;
  defaultConfig: Record<string, unknown>;
  component: MinigameComponent;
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

export function listRegisteredMinigames(): MinigameDefinition[] {
  return Object.values(MINIGAME_REGISTRY);
}

export function getMinigameDefinition(gameType: string): MinigameDefinition | undefined {
  return MINIGAME_REGISTRY[gameType];
}
