ALTER TABLE `colors` ADD COLUMN `multi_color_hexes` text;
--> statement-breakpoint
ALTER TABLE `colors` ADD COLUMN `multi_color_direction` text;
--> statement-breakpoint
UPDATE `colors` SET `multi_color_hexes` = `hex` WHERE `multi_color_hexes` IS NULL AND instr(`hex`, ',') > 0;
