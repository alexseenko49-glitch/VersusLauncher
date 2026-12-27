package versus.cosmetics;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Matrix3f;
import com.mojang.math.Matrix4f;
import com.mojang.math.Vector3f;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.PlayerModel;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.MultiBufferSource;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.Items;

public final class CosmeticsLayer extends RenderLayer<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> {
    private static final ResourceLocation WHITE = ResourceLocation.tryParse("textures/block/snow.png");

    public CosmeticsLayer(RenderLayerParent<AbstractClientPlayer, PlayerModel<AbstractClientPlayer>> parent) {
        super(parent);
    }

    @Override
    public void render(PoseStack stack, MultiBufferSource buffers, int light, AbstractClientPlayer player,
                       float limbSwing, float limbAmount, float partialTick, float age, float headYaw, float headPitch) {
        if (player != Minecraft.getInstance().player || player.isInvisible() || !Cosmetics.ready()) return;
        Matrix4f pose = stack.last().pose();
        Matrix3f normals = stack.last().normal();
        VertexConsumer out = buffers.getBuffer(RenderType.entityCutoutNoCull(WHITE));
        boolean elytra = player.getItemBySlot(EquipmentSlot.CHEST).getItem() == Items.ELYTRA;
        PlayerModel<AbstractClientPlayer> model = this.getParentModel();
        Cosmetics.draw((x, y, z, nx, ny, nz, rgb, glow) -> {
            Vector3f n = new Vector3f(nx, ny, nz);
            n.transform(normals);
            out.vertex(pose, x, y, z).color(rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255, 255).uv(0.5f, 0.5f)
                .overlayCoords(OverlayTexture.NO_OVERLAY).uv2(glow ? 0xF000F0 : light).normal(n.x(), n.y(), n.z()).endVertex();
        }, bone(model.body), bone(model.head), elytra);
    }

    private static Cosmetics.Bone bone(ModelPart p) {
        return new Cosmetics.Bone(p.x, p.y, p.z, p.xRot, p.yRot, p.zRot);
    }
}
