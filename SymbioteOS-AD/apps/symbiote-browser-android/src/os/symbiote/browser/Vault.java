package os.symbiote.browser;

/** Where a tab lives. Remora carries two vaults; Private is a place without a memory, not a vault. */
enum Vault {
  COLONY("Symbiote Colony", "Colony", "Symbiote Colony", 0xFFE24A4A, 0xFFF2A6A6, 0xFF6E1A1A, 0xFF1A0909),
  WORK("Work/Personal", "Work/Personal", "Work-Personal", 0xFFF08A24, 0xFFF7C98A, 0xFF6A3A0A, 0xFF1A1006),
  PRIVATE("Private", "Private", "", 0xFFA9A3B5, 0xFFF3EFF8, 0xFF2A2A33, 0xFF101014);

  final String title, brief, folder;
  final int bright, soft, deep, black;
  Vault(String title, String brief, String folder, int bright, int soft, int deep, int black) {
    this.title = title; this.brief = brief; this.folder = folder; this.bright = bright; this.soft = soft; this.deep = deep; this.black = black;
  }
  /** The engine keeps cookies, sign-ins, site storage and cache apart by this name. */
  String context() { return this == PRIVATE ? null : "vault-" + (this == COLONY ? "colony" : "work"); }
  boolean keeps() { return this != PRIVATE; }
  Vault other() { return this == COLONY ? WORK : COLONY; }
  static Vault of(String name) { for (Vault v : values()) if (v.name().equals(name)) return v; return COLONY; }
}
