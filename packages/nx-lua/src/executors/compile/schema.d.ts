export interface CompileExecutorSchema {
  lua?: string;
  commandPrefix?: string[];
  luaVersion?: string;
  rocksTree?: string;
  outDir?: string;
  modulePaths?: string[];
  typeRoots?: string[];
  globals?: string[];
  genTarget?: string;
  genCompat?: string;
  specDir?: string;
  skip?: string[];
  only?: string;
  hooks?: string[];
  check?: boolean;
}
