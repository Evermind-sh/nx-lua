export interface LoadCheckExecutorSchema {
  lua?: string;
  commandPrefix?: string[];
  dir?: string;
  compiled?: boolean;
  exclude?: string[];
}
