// What the browser gets. Shared by the API and the interface, so it holds types and tiny helpers only.
export type Shape = "9:16" | "1:1" | "16:9";
export const SHAPES: { id: Shape; name: string; use: string }[] = [
  { id: "9:16", name: "Vertical", use: "TikTok, Reels, Shorts" },
  { id: "1:1", name: "Square", use: "Feeds" },
  { id: "16:9", name: "Wide", use: "YouTube, websites" },
];

export interface FileView {
  id: string;
  name: string;
  kind: "video" | "audio";
  seconds: number;
  bytes: number;
  width: number;
  height: number;
  state: string;
  url: string;
  poster: string | null;
  strip: string | null;
  peaks: number[] | null;
}
export interface RenderView {
  id: string;
  shape: Shape;
  state: "queued" | "working" | "done" | "failed" | "cancelled";
  stage: string | null;
  progress: number;
  cost: number;
  error: string | null;
  url: string | null;
  poster: string | null;
  download: string | null;
  captions: string | null;
  seconds: number;
  bytes: number;
  ahead: number;
}
export interface VersionView {
  id: string;
  number: number;
  request: string | null;
  summary: string | null;
  renders: RenderView[];
}
export interface VideoView {
  id: string;
  title: string;
  position: number;
  styleId: string | null;
  styleName: string | null;
  fileIds: string[];
  changeCost: number;
  freeLeft: number;
  versions: VersionView[];
}
export interface StyleView {
  id: string;
  name: string;
  group: string;
  about: string;
  aspect: Shape;
  inputs: string[];
  wants: string | null;
  comingSoon: string | null;
  /** The speaker is heard and never seen. */
  voiceOnly: boolean;
  preview: string | null;
  poster: string | null;
}
export interface MessageView {
  id: string;
  role: "user" | "assistant";
  kind: "text" | "upload" | "question" | "styles" | "confirm" | "video" | "error";
  text: string;
  data: Record<string, unknown>;
  at: string;
}
export interface ProjectView {
  id: string;
  title: string;
  state: string;
  error: string | null;
  files: FileView[];
  messages: MessageView[];
  videos: VideoView[];
  credits: number;
  changeCost: number;
  freeLeft: number;
  busy: boolean;
  styles: string[];
  /** Somebody talks to the camera, so it matters whether a style shows them. */
  onCamera: boolean;
}
export interface ProjectCard {
  id: string;
  title: string;
  state: string;
  updatedAt: string;
  poster: string | null;
  seconds: number;
  videos: number;
}

export const STAGES: Record<string, string> = {
  waiting: "Waiting for its turn",
  planning: "Planning the edit",
  cutting: "Cutting your footage",
  cutout: "Separating you from the background",
  building: "Placing words and graphics",
  sound: "Mixing the sound",
  drawing: "Drawing every frame",
  finishing: "Finishing up",
};
export const mmss = (s: number) => {
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
