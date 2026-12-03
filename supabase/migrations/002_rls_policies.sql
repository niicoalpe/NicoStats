CREATE POLICY "Permitir lectura de sesiones" ON sessions FOR SELECT USING (true);
CREATE POLICY "Permitir insertar sesiones manuales" ON sessions FOR INSERT WITH CHECK (true);
CREATE POLICY "Permitir actualizar sesiones" ON sessions FOR UPDATE USING (true);
