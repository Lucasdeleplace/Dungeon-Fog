import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { DmKind, ResolveChoice } from '@dungeon-fog/shared';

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
}

export class DmDto {
  @IsString()
  kind!: DmKind;

  @IsOptional()
  @IsString()
  question?: string;
}
