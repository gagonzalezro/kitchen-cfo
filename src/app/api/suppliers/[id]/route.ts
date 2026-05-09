// src/app/api/suppliers/[id]/route.ts
// PUT /api/suppliers/[id] — update supplier
// DELETE /api/suppliers/[id] — delete supplier (protected if has purchases)

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { UpdateSupplierSchema } from "@/domain/schemas/suppliers";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { brandId } = await requirePermission("suppliers:write");
    const { id } = await params;

    const existing = await prisma.supplier.findFirst({
      where: { id, restaurantId: brandId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = UpdateSupplierSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await prisma.supplier.update({
      where: { id },
      data: parsed.data,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { brandId } = await requirePermission("suppliers:write");
    const { id } = await params;

    const existing = await prisma.supplier.findFirst({
      where: { id, restaurantId: brandId },
      include: { _count: { select: { purchases: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    if (existing._count.purchases > 0) {
      return NextResponse.json(
        { error: `Cannot delete: supplier has ${existing._count.purchases} purchase batch(es). Remove them first.` },
        { status: 409 }
      );
    }

    await prisma.supplier.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleTenantError(error);
  }
}
