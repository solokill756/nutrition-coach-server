import { Column, Entity, PrimaryColumn } from "typeorm";
import type { SavedLabel } from "../types";

/** The scanned label of a `Food` row. FoodLabelSchemaService owns the table, so synchronize skips it. */
@Entity({ name: "FoodLabel", synchronize: false })
export class FoodLabelEntity {
  @PrimaryColumn({ type: "bigint", name: "FoodId" })
  foodId!: number;

  @Column({ type: "text", name: "Barcode", nullable: true })
  barcode!: string | null;

  @Column({ type: "text", name: "Source" })
  source!: "ai" | "manual";

  @Column({ type: "jsonb", name: "Label" })
  label!: SavedLabel;

  @Column({ type: "timestamp with time zone", name: "ScannedAt", default: () => "now()" })
  scannedAt!: Date;
}
