-- "Other" → "More services", "Something else" → "Other service" (names only; slugs stay the same).
UPDATE "CategoryTranslation" t SET name = CASE t.locale WHEN 'ro' THEN 'Mai multe servicii' ELSE 'More services' END
  FROM "ServiceCategory" c WHERE c.id = t."categoryId" AND c.slug = 'other-services' AND t.locale IN ('en', 'ro');
UPDATE "CategoryTranslation" t SET name = CASE t.locale WHEN 'ro' THEN 'Alt serviciu' ELSE 'Other service' END
  FROM "ServiceCategory" c WHERE c.id = t."categoryId" AND c.slug = 'other' AND t.locale IN ('en', 'ro');
UPDATE "ServiceCategory" SET icon = '🔎' WHERE slug = 'other';
