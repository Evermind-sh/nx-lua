export interface TestExecutorSchema {
  lua?: string;
  luaVersion?: string;
  rocksTree?: string;
  outDir?: string;
  modulePaths?: string[];
  specDir?: string;
  compiled?: boolean;
  luaPaths?: string[];
  cpath?: string[];
  helpers?: string[];
  busted?: string;
  commandPrefix?: string[];
  seed?: number;
  coverage?: boolean;
  coverageThreshold?: number;
  coverageDir?: string;
  coverageReasonCheck?: string;
  parallel?: number;
}
