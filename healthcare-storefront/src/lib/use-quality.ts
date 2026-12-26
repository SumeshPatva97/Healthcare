"use client";

import { useSyncExternalStore } from "react";
import { getChoice, getQuality, isMoving, subscribeToQuality, type Quality, type QualityChoice } from "./quality";
import { getTheme, subscribeToTheme, type Theme } from "./theme";

/** The server cannot know the device, so it always sends the still picture. */
export const useQuality = (): Quality => useSyncExternalStore(subscribeToQuality, getQuality, () => "static");
export const useChoice = (): QualityChoice => useSyncExternalStore(subscribeToQuality, getChoice, () => "auto");
export const useMoving = (): boolean => useSyncExternalStore(subscribeToQuality, isMoving, () => true);
export const useTheme = (): Theme => useSyncExternalStore(subscribeToTheme, getTheme, () => "dark");
