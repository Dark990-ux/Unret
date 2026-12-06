-- Search: the largest service radius per country, and professionals near a place.
CREATE INDEX "ProfessionalProfile_countryCode_visibility_serviceRadiusKm_idx" ON "ProfessionalProfile"("countryCode", "visibility", "serviceRadiusKm");
CREATE INDEX "ProfessionalProfile_countryCode_visibility_baseLat_baseLng_idx" ON "ProfessionalProfile"("countryCode", "visibility", "baseLat", "baseLng");
