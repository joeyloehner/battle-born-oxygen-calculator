export type TankType = "gas" | "lox";

export type Tank = {
  id: string;
  name: string;
  type: TankType;
  factor: number;
};

export type TankDraft = {
  name: string;
  type: TankType;
  factor: number;
};
