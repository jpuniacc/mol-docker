-- 20261221: MERGE POSBEN por CODBEN+CODCLI+CODCARR+ANO+PERIODO, sin exigir ORDEN=1.
-- U+ puede dejar CAE en ORDEN 5 y dto. diciembre en ORDEN 2; el MERGE anterior insertaba otra fila.
-- TEST_UNIACC. No aplicar en PROD sin pedido explícito.
-- ANSI_NULLS / QUOTED_IDENTIFIER ON: sqlcmd los apaga por defecto.

SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

DECLARE @sql nvarchar(max) = OBJECT_DEFINITION(OBJECT_ID('dbo.sp_mol_grabar_plan_pagos'));
IF @sql IS NULL THROW 50000, 'No existe dbo.sp_mol_grabar_plan_pagos', 1;

IF CHARINDEX(N'AND p.ORDEN = 1', @sql) = 0
   AND CHARINDEX(N'MERGE dbo.MT_POSBEN AS p', @sql) > 0
BEGIN
  PRINT 'Patch POSBEN upsert sin ORDEN ya aplicado';
  RETURN;
END

IF LEFT(LTRIM(@sql), 6) = 'CREATE'
  SET @sql = STUFF(LTRIM(@sql), 1, 6, 'ALTER');

DECLARE @old nvarchar(200) = N'AND p.ORDEN = 1';
IF CHARINDEX(@old, @sql) = 0
BEGIN
  SET @old = N'AND p.ORDEN = 1';
  SET @sql = REPLACE(@sql, CHAR(13)+CHAR(10), CHAR(10));
END
IF CHARINDEX(N'AND p.ORDEN = 1', @sql) = 0
  THROW 50000, 'Patron AND p.ORDEN = 1 no encontrado', 1;

SET @sql = REPLACE(@sql, N'AND p.ORDEN = 1' + CHAR(13) + CHAR(10), N'');
IF CHARINDEX(N'AND p.ORDEN = 1', @sql) > 0
  SET @sql = REPLACE(@sql, N'AND p.ORDEN = 1' + CHAR(10), N'');
IF CHARINDEX(N'AND p.ORDEN = 1', @sql) > 0
  SET @sql = REPLACE(@sql, N'           AND p.ORDEN = 1', N'');

IF CHARINDEX(N'AND p.ORDEN = 1', @sql) > 0
  THROW 50000, 'Quedo AND p.ORDEN = 1 tras el patch', 1;

EXEC sys.sp_executesql @sql;
PRINT 'Patch POSBEN upsert sin ORDEN aplicado';
