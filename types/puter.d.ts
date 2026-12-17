export interface PuterTxt2ImgOptions {
  provider?: string;
  model?: string;
  quality?: string;
  ratio?: {
    w: number;
    h: number;
  };
  input_image?: string;
  input_images?: string[];
  puter_output_path?: string;
  test_mode?: boolean;
  testMode?: boolean;
}

export interface PuterAIModel {
  id: string;
  name?: string;
  provider?: string;
  capabilities?: string[];
}

export interface PuterAuthUser {
  username: string;
  email?: string;
  id?: string;
}

export interface PuterAuth {
  isSignedIn(): Promise<boolean>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  getUser(): Promise<PuterAuthUser | null>;
}

export interface PuterAI {
  txt2img(prompt: string, testMode?: boolean): Promise<HTMLImageElement>;
  txt2img(prompt: string, options?: PuterTxt2ImgOptions): Promise<HTMLImageElement>;
  listModels?(): Promise<PuterAIModel[] | string[]>;
  chat?(prompt: string | any[], options?: any): Promise<any>;
}

export interface Puter {
  ai: PuterAI;
  auth: PuterAuth;
  fs?: any;
}

declare global {
  interface Window {
    puter: Puter;
  }
}

export {};
