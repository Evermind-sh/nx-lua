export interface LibraryGeneratorSchema {
  directory: string;
  name?: string;
  language?: "teal" | "lua";
  tags?: string[];
  skipFormat?: boolean;
}
