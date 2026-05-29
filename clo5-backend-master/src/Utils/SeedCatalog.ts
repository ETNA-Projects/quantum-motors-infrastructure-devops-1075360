import { PrismaConnection } from "./PrismaConnection";

type ModelType = "SEDAN" | "SUV" | "HATCH";

type SeedModel = {
  id: number;
  name: string;
  description: string;
  price: number;
  type: ModelType;
};

type SeedFinish = {
  id: number;
  name: string;
  description: string;
  price: number;
};

type SeedBattery = {
  id: number;
  name: string;
  description: string;
  power: number;
  capacity: number;
  price: number;
};

type SeedColor = {
  id: number;
  code: string;
  name: string;
  description: string;
  price: number;
  hexa: string;
};

type SeedCar = {
  id: number;
  code: string;
  modelId: number;
  finishId: number;
  batteryId: number;
};

const MODELS: SeedModel[] = [
  {
    id: 1,
    name: "Electron",
    description: "SUV electrique moderne, confortable et polyvalent.",
    price: 60000,
    type: "SUV",
  },
  {
    id: 2,
    name: "Volt",
    description: "Berline electrique premium orientee confort.",
    price: 75000,
    type: "SEDAN",
  },
  {
    id: 3,
    name: "Spark",
    description: "Modele compact pour un usage urbain quotidien.",
    price: 40000,
    type: "HATCH",
  },
  {
    id: 4,
    name: "Pulse",
    description: "Hatch dynamique avec bonnes performances.",
    price: 50000,
    type: "HATCH",
  },
  {
    id: 5,
    name: "Zenith",
    description: "Berline elegante avec grande autonomie.",
    price: 65000,
    type: "SEDAN",
  },
];

const FINISHES: SeedFinish[] = [
  {
    id: 1,
    name: "Eco",
    description: "Finition orientee efficacite.",
    price: 0,
  },
  {
    id: 2,
    name: "Confort",
    description: "Finition equilibree avec equipements avances.",
    price: 1100.99,
  },
  {
    id: 3,
    name: "Sport",
    description: "Finition dynamique pour une conduite engagee.",
    price: 2895.99,
  },
  {
    id: 4,
    name: "Ultra",
    description: "Finition haut de gamme avec options maximales.",
    price: 3500.99,
  },
];

const BATTERIES: SeedBattery[] = [
  {
    id: 1,
    name: "Batterie Standard",
    description: "Batterie de base pour un usage quotidien.",
    power: 150,
    capacity: 50,
    price: 0,
  },
  {
    id: 2,
    name: "Batterie Etendue",
    description: "Batterie pour plus d autonomie.",
    power: 200,
    capacity: 70,
    price: 1500,
  },
  {
    id: 3,
    name: "Batterie Extreme",
    description: "Batterie haute performance pour longs trajets.",
    power: 250,
    capacity: 90,
    price: 2000,
  },
];

const COLORS: SeedColor[] = [
  {
    id: 1,
    code: "WHI",
    name: "Blanc",
    description: "Blanc",
    price: 0,
    hexa: "FFFFFF",
  },
  {
    id: 2,
    code: "BLK",
    name: "Noir",
    description: "Noir",
    price: 0,
    hexa: "000000",
  },
  {
    id: 3,
    code: "REI",
    name: "Rouge intense",
    description: "Rouge intense",
    price: 150.99,
    hexa: "FF2400",
  },
  {
    id: 4,
    code: "BLC",
    name: "Bleu ciel",
    description: "Bleu ciel",
    price: 120.99,
    hexa: "77B5FE",
  },
  {
    id: 5,
    code: "GRC",
    name: "Gris cosmos",
    description: "Gris cosmos",
    price: 150.99,
    hexa: "D3D3D3",
  },
  {
    id: 6,
    code: "YEL",
    name: "Jaune brillant",
    description: "Jaune brillant",
    price: 199.99,
    hexa: "FFFF00",
  },
];

const CARS: SeedCar[] = [
  { id: 1, code: "EES", modelId: 1, finishId: 1, batteryId: 1 },
  { id: 2, code: "EEA", modelId: 1, finishId: 1, batteryId: 2 },
  { id: 3, code: "EEB", modelId: 1, finishId: 1, batteryId: 3 },
  { id: 4, code: "ECS", modelId: 1, finishId: 2, batteryId: 1 },
  { id: 5, code: "ECA", modelId: 1, finishId: 2, batteryId: 2 },
  { id: 6, code: "ECB", modelId: 1, finishId: 2, batteryId: 3 },
  { id: 7, code: "VCS", modelId: 2, finishId: 2, batteryId: 1 },
  { id: 8, code: "VCA", modelId: 2, finishId: 2, batteryId: 2 },
  { id: 9, code: "VCB", modelId: 2, finishId: 2, batteryId: 3 },
  { id: 10, code: "VUS", modelId: 2, finishId: 4, batteryId: 1 },
  { id: 11, code: "VUA", modelId: 2, finishId: 4, batteryId: 2 },
  { id: 12, code: "VUB", modelId: 2, finishId: 4, batteryId: 3 },
  { id: 13, code: "SES", modelId: 3, finishId: 1, batteryId: 1 },
  { id: 14, code: "SEA", modelId: 3, finishId: 1, batteryId: 2 },
  { id: 15, code: "SEB", modelId: 3, finishId: 1, batteryId: 3 },
  { id: 16, code: "SCS", modelId: 3, finishId: 2, batteryId: 1 },
  { id: 17, code: "SCA", modelId: 3, finishId: 2, batteryId: 2 },
  { id: 18, code: "SCB", modelId: 3, finishId: 2, batteryId: 3 },
  { id: 19, code: "PSS", modelId: 4, finishId: 3, batteryId: 1 },
  { id: 20, code: "PSA", modelId: 4, finishId: 3, batteryId: 2 },
  { id: 21, code: "PSB", modelId: 4, finishId: 3, batteryId: 3 },
  { id: 22, code: "PUS", modelId: 4, finishId: 4, batteryId: 1 },
  { id: 23, code: "PUA", modelId: 4, finishId: 4, batteryId: 2 },
  { id: 24, code: "PUB", modelId: 4, finishId: 4, batteryId: 3 },
  { id: 25, code: "ZSS", modelId: 5, finishId: 3, batteryId: 1 },
  { id: 26, code: "ZSA", modelId: 5, finishId: 3, batteryId: 2 },
  { id: 27, code: "ZSB", modelId: 5, finishId: 3, batteryId: 3 },
  { id: 28, code: "ZUS", modelId: 5, finishId: 4, batteryId: 1 },
  { id: 29, code: "ZUA", modelId: 5, finishId: 4, batteryId: 2 },
  { id: 30, code: "ZUB", modelId: 5, finishId: 4, batteryId: 3 },
  { id: 31, code: "ESS", modelId: 1, finishId: 3, batteryId: 1 },
  { id: 32, code: "ESA", modelId: 1, finishId: 3, batteryId: 2 },
  { id: 33, code: "ESB", modelId: 1, finishId: 3, batteryId: 3 },
];

const FINISH_MODEL_RELATIONS: Array<{ finishId: number; modelIds: number[] }> = [
  { finishId: 1, modelIds: [1, 3] },
  { finishId: 2, modelIds: [1, 2, 3] },
  { finishId: 3, modelIds: [1, 4, 5] },
  { finishId: 4, modelIds: [2, 4, 5] },
];

const ALL_BATTERY_IDS = [1, 2, 3];
const ALL_COLOR_IDS = [1, 2, 3, 4, 5, 6];

const EXPECTED_SIZES = {
  models: MODELS.length,
  finishes: FINISHES.length,
  batteries: BATTERIES.length,
  colors: COLORS.length,
  cars: CARS.length,
};

export async function ensureCatalogSeed(): Promise<void> {
  const prisma = PrismaConnection.getInstance();
  const forceReseed = process.env.FORCE_CATALOG_RESEED === "true";

  const [modelCount, finishCount, batteryCount, colorCount, carCount] =
    await Promise.all([
      prisma.model.count(),
      prisma.finish.count(),
      prisma.battery.count(),
      prisma.color.count(),
      prisma.car.count(),
    ]);

  const hasCompleteCatalog =
    modelCount >= EXPECTED_SIZES.models &&
    finishCount >= EXPECTED_SIZES.finishes &&
    batteryCount >= EXPECTED_SIZES.batteries &&
    colorCount >= EXPECTED_SIZES.colors &&
    carCount >= EXPECTED_SIZES.cars;

  if (hasCompleteCatalog && !forceReseed) {
    return;
  }

  console.log(
    forceReseed
      ? "FORCE_CATALOG_RESEED is enabled. Re-applying catalog seed..."
      : "Catalog is empty or partial. Ensuring initial data in database..."
  );

  for (const model of MODELS) {
    await prisma.model.upsert({
      where: { id: model.id },
      update: {
        name: model.name,
        description: model.description,
        price: model.price,
        type: model.type,
      },
      create: model,
    });
  }

  for (const finish of FINISHES) {
    await prisma.finish.upsert({
      where: { id: finish.id },
      update: {
        name: finish.name,
        description: finish.description,
        price: finish.price,
      },
      create: finish,
    });
  }

  for (const battery of BATTERIES) {
    await prisma.battery.upsert({
      where: { id: battery.id },
      update: {
        name: battery.name,
        description: battery.description,
        power: battery.power,
        capacity: battery.capacity,
        price: battery.price,
      },
      create: battery,
    });
  }

  for (const color of COLORS) {
    await prisma.color.upsert({
      where: { id: color.id },
      update: {
        code: color.code,
        name: color.name,
        description: color.description,
        price: color.price,
        hexa: color.hexa,
      },
      create: color,
    });
  }

  for (const relation of FINISH_MODEL_RELATIONS) {
    await prisma.finish.update({
      where: { id: relation.finishId },
      data: {
        models: {
          set: relation.modelIds.map((id) => ({ id })),
        },
        batteries: {
          set: ALL_BATTERY_IDS.map((id) => ({ id })),
        },
        colors: {
          set: ALL_COLOR_IDS.map((id) => ({ id })),
        },
      },
    });
  }

  for (const car of CARS) {
    await prisma.car.upsert({
      where: { code: car.code },
      update: {
        model: { connect: { id: car.modelId } },
        finish: { connect: { id: car.finishId } },
        battery: { connect: { id: car.batteryId } },
      },
      create: {
        code: car.code,
        model: { connect: { id: car.modelId } },
        finish: { connect: { id: car.finishId } },
        battery: { connect: { id: car.batteryId } },
      },
    });
  }

  console.log("Catalog seed check completed.");
}
