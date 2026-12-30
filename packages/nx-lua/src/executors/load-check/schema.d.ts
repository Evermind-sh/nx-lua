export interface LoadCheckExecutorSchema {
  lua?: string;
  dir?: string;
  compiled?: boolean;
  exclude?: string[];
}
