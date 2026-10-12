-- 0044: Đổi sentinel "Không giới hạn" trong plans.features từ >= 9999 → -1
--
-- Thống nhất mật hiệu vô hạn về -1 — khớp với code đọc sẵn của BE
-- (plan.service.getMyPlanUsage: limit === -1) và candidate PricingComponent
-- (formatQuota: value === -1). Admin form trước đây ghi 9999 khi admin để
-- trống quota → các row data cũ cần chuyển sang -1.
--
-- Idempotent: chạy lại vẫn ra -1 (giá trị -1 không thỏa điều kiện >= 9999).
-- Giá trị non-number (nếu có) giữ nguyên; key không thuộc 5 quota chuẩn
-- cũng giữ nguyên.

UPDATE plans p
SET features = COALESCE((
    SELECT jsonb_object_agg(
        e.key,
        CASE
            WHEN jsonb_typeof(e.value) = 'number'
                 AND (e.value #>> '{}')::numeric >= 9999
                THEN to_jsonb(-1)
            ELSE e.value
        END
    )
    FROM jsonb_each(p.features) e
), p.features);
