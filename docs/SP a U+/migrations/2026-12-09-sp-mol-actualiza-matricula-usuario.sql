-- 20261210 JPS flujo cierre ficha: SP recibe @USUARIO caja MOL (test 69065 / prod 68678)
-- para que MT_ALUMNO.USUARIO no quede en "MOL" al grabar; commit ab5dc23 (API 5a5810a).
-- TEST_UNIACC. Caller: uniacc-api grabar-plan-pagos → USUARIO_CAJA_MOL.

CREATE OR ALTER PROCEDURE dbo.SP_MOL_ACTUALIZA_MATRICULA_FIRMADA
(
    @CODCLI VARCHAR(20),
    @USUARIO VARCHAR(8)
)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @FECHA_MAT DATETIME = GETDATE();

    BEGIN TRY
        IF @CODCLI IS NULL OR LTRIM(RTRIM(@CODCLI)) = ''
        BEGIN
            SELECT
                'ERROR' AS RESULTADO,
                'El CODCLI es obligatorio.' AS MENSAJE,
                @CODCLI AS CODCLI;
            RETURN;
        END;

        IF @USUARIO IS NULL OR LTRIM(RTRIM(@USUARIO)) = ''
        BEGIN
            SELECT
                'ERROR' AS RESULTADO,
                'El USUARIO es obligatorio.' AS MENSAJE,
                @CODCLI AS CODCLI;
            RETURN;
        END;

        IF NOT EXISTS (SELECT 1 FROM MT_ALUMNO WHERE CODCLI = @CODCLI)
        BEGIN
            SELECT
                'ERROR' AS RESULTADO,
                'El CODCLI no existe en MT_ALUMNO.' AS MENSAJE,
                @CODCLI AS CODCLI;
            RETURN;
        END;

        BEGIN TRANSACTION;

        UPDATE MT_ALUMNO
        SET
            ANO_MAT = 2027,
            PERIODO_MAT = 1,
            PERIODOS = 2,
            FEC_MAT = @FECHA_MAT,
            USUARIO = @USUARIO,
            FECMOD = GETDATE()
        WHERE CODCLI = @CODCLI;

        IF @@ROWCOUNT = 0
        BEGIN
            ROLLBACK TRANSACTION;
            SELECT
                'ERROR' AS RESULTADO,
                'No fue posible actualizar el registro en MT_ALUMNO.' AS MENSAJE,
                @CODCLI AS CODCLI;
            RETURN;
        END;

        COMMIT TRANSACTION;

        SELECT
            'OK' AS RESULTADO,
            'Matrícula actualizada correctamente.' AS MENSAJE,
            @CODCLI AS CODCLI,
            2027 AS ANO_MAT,
            1 AS PERIODO_MAT,
            2 AS PERIODOS,
            @FECHA_MAT AS FECHA_MAT,
            @USUARIO AS USUARIO;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;

        SELECT
            'ERROR' AS RESULTADO,
            ERROR_MESSAGE() AS MENSAJE,
            @CODCLI AS CODCLI;
    END CATCH;
END;
