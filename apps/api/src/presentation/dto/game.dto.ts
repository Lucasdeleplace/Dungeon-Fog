import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DmKind, ResolveChoice, ShopItemId, ShopWishBias } from '@dungeon-fog/shared';

export class ExploreDto {
  @IsInt()
  @Min(0)
  @Max(4)
  x!: number;

  @IsInt()
  @Min(0)
  @Max(4)
  y!: number;
}

export class ResolveDto {
  @IsIn(['fight', 'flee', 'open', 'accept'])
  choice!: ResolveChoice;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2)
  riddleChoice?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1)
  forkChoice?: number;

  @IsOptional()
  @IsIn(['accept', 'refuse'])
  bargainChoice?: 'accept' | 'refuse';
}

export class DmDto {
  @IsString()
  kind!: DmKind;

  @IsOptional()
  @IsString()
  question?: string;
}

const SHOP_IDS: ShopItemId[] = [
  'lantern',
  'sonar',
  'reroll',
  'pact',
  'audience',
  'wish',
  'smoke',
  'temper',
];

export class ShopPurchaseDto {
  @IsIn(SHOP_IDS)
  itemId!: ShopItemId;

  @IsOptional()
  @IsIn(['TREASURE', 'HEAL'])
  wishBias?: ShopWishBias;
}
