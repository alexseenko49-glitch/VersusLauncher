package versus.cosmetics.mixin;

import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import versus.cosmetics.CosmeticsLayer;

@Mixin(AvatarRenderer.class)
public abstract class PlayerRendererMixin extends LivingEntityRenderer<AbstractClientPlayer, AvatarRenderState, PlayerModel> {
    private PlayerRendererMixin() {
        super(null, null, 0);
    }

    @Unique
    private boolean versus$added;

    @Inject(method = "<init>", at = @At("RETURN"))
    private void versus$addCosmetics(CallbackInfo ci) {
        if (versus$added) return;
        versus$added = true;
        this.addLayer(new CosmeticsLayer(this));
    }
}
