package versus.cosmetics;

import com.mojang.blaze3d.vertex.PoseStack;
import org.joml.Matrix3f;
import org.joml.Matrix4f;
import org.joml.Vector3f;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.Items;

public final class CosmeticsLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
    private static final Identifier WHITE = Identifier.tryParse("textures/block/snow.png");

    public CosmeticsLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
        super(parent);
    }

    @Override
    public void submit(PoseStack stack, SubmitNodeCollector nodes, int light, AvatarRenderState state, float headYaw, float headPitch) {
        LocalPlayer player = Minecraft.getInstance().player;
        if (player == null || state.id != player.getId() || state.isInvisible || !Cosmetics.ready()) return;
        boolean elytra = player.getItemBySlot(EquipmentSlot.CHEST).getItem() == Items.ELYTRA;
        PlayerModel model = this.getParentModel();
        // Кадр рисуется позже, поэтому положение тела запоминаем сейчас.
        Cosmetics.Bone body = bone(model.body);
        Cosmetics.Bone head = bone(model.head);
        nodes.submitCustomGeometry(stack, RenderTypes.entityCutoutNoCull(WHITE), (last, out) -> {
            Matrix4f pose = last.pose();
            Matrix3f normals = last.normal();
            Cosmetics.draw((x, y, z, nx, ny, nz, rgb, glow) -> {
                Vector3f n = new Vector3f(nx, ny, nz);
                normals.transform(n);
                out.addVertex(pose, x, y, z).setColor(rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255, 255).setUv(0.5f, 0.5f)
                    .setOverlay(OverlayTexture.NO_OVERLAY).setLight(glow ? 0xF000F0 : light).setNormal(n.x(), n.y(), n.z());
            }, body, head, elytra);
        });
    }

    private static Cosmetics.Bone bone(ModelPart p) {
        return new Cosmetics.Bone(p.x, p.y, p.z, p.xRot, p.yRot, p.zRot);
    }
}
