-- Papel acima do admin (pedido do Gui, 15/12): só o superadmin promove ou
-- rebaixa admins. ADD VALUE não pode ser usado na mesma transação em que é
-- criado, então a promoção do primeiro superadmin vai num comando separado
-- (rodado à parte no SQL Editor, fica no audit_log pelo gatilho da 0020).
ALTER TYPE "public"."player_role" ADD VALUE IF NOT EXISTS 'superadmin' BEFORE 'admin';
