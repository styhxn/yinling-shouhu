import React from "react";
import { onTtsState, type TtsState } from "./tts.js";

export function useTtsState(): TtsState {
  const [state, setState] = React.useState<TtsState>("idle");
  React.useEffect(() => onTtsState(setState), []);
  return state;
}
